#!/usr/bin/env python3
"""使用 Mojang 正式服务端冒烟校验已构建的原样 ZIP；不读取已有世界。"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit
from urllib.request import urlopen


MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
EULA = 'https://aka.ms/MinecraftEULA'
PACKS = {
    '1.16.2': 'ybih-1.16.2-1.19.3',
    '1.19.4': 'ybih-1.19.4',
    '1.20.1': 'ybih-1.20-1.20.4',
    '1.20.5': 'ybih-1.20.5-1.21.4',
    '1.21.4': 'ybih-1.20.5-1.21.4',
    '1.21.5': 'ybih-1.21.5-26.3',
    '26.3': 'ybih-1.21.5-26.3',
}
BOOK_FUNCTION = 'ybih:admin/book'
GIVE_FUNCTION = 'ybih:player/give_buttons'
LOAD_ERROR = re.compile(
    r'Failed to load function|Whilst parsing command|Failed to (?:execute|run) function|'
    r'Failed to load (?:data ?packs?|tags?)|Parsing error loading custom advancement|'
    r'(?:Couldn.t|Failed to) (?:parse|load|read) (?:advancement|pack metadata)|'
    r'Couldn.t load tag|Failed to execute reload|'
    r'/ERROR\].*\bybih\b|\b(?:WARN|ERROR)\b.*\bybih\b.*(?:incompatible|made for|missing|invalid)|'
    r'An unexpected error occurred while trying to execute that command',
    re.IGNORECASE,
)


def checked_url(url):
    parsed = urlsplit(url)
    if (parsed.scheme != 'https' or parsed.netloc not in
            {'piston-meta.mojang.com', 'piston-data.mojang.com', 'launcher.mojang.com'}):
        raise ValueError(f'不是 Mojang 官方 HTTPS 地址：{url}')
    return url


def fetch(url, limit, destination=None):
    """限制下载大小；流式写入 JAR，返回精确字节 SHA-1。"""
    checked_url(url)
    digest = hashlib.sha1(usedforsecurity=False)
    with urlopen(url, timeout=30) as response:
        checked_url(response.geturl())
        if destination is None:
            data = response.read(limit + 1)
            if len(data) > limit:
                raise ValueError(f'官方元数据超出大小上限：{url}')
            return data
        size = 0
        with destination.open('xb') as output:
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise ValueError(f'官方下载超出声明大小：{url}')
                digest.update(chunk)
                output.write(chunk)
    return size, digest.hexdigest()


def official_server(version):
    manifest = json.loads(fetch(MANIFEST, 4 * 1024 * 1024))
    releases = [row for row in manifest['versions'] if row['id'] == version and row['type'] == 'release']
    if len(releases) != 1:
        raise ValueError(f'Mojang manifest 未唯一声明正式版 {version}，不能用快照替代')
    release = releases[0]
    raw = fetch(release['url'], 2 * 1024 * 1024)
    metadata_hash = hashlib.sha1(raw, usedforsecurity=False).hexdigest()
    if metadata_hash != release['sha1']:
        raise ValueError(f'{version} 版本元数据 SHA-1 与官方 manifest 不符')
    metadata = json.loads(raw)
    if metadata['id'] != version or metadata['type'] != 'release':
        raise ValueError(f'{version} 版本元数据身份不符')
    download = metadata['downloads']['server']
    print(f'{version} 官方元数据 SHA-1：{metadata_hash}', flush=True)
    return metadata['javaVersion']['majorVersion'], download


def select_jar(download, local_jar, temporary):
    if local_jar is not None:
        jar = local_jar.resolve(strict=True)
        with jar.open('rb') as stream:
            size = os.fstat(stream.fileno()).st_size
            digest = hashlib.file_digest(stream, lambda: hashlib.sha1(usedforsecurity=False)).hexdigest()
    else:
        jar = temporary / 'server.jar'
        size, digest = fetch(download['url'], download['size'], jar)
    if size != download['size'] or digest != download['sha1']:
        raise ValueError(f'服务端 JAR 与 Mojang 声明不符：大小 {size}，SHA-1 {digest}')
    print(f'官方服务端 JAR：{size} 字节，SHA-1 {digest}', flush=True)
    return jar


def check_java(java, expected):
    java_info = subprocess.run([java, '-version'], check=True, capture_output=True, timeout=20)
    text = (java_info.stdout + java_info.stderr).decode('utf-8', errors='replace')
    match = re.search(r'\bversion "(?:1\.)?(\d+)', text)
    if not match or int(match[1]) != expected:
        raise ValueError(f'官方版本需要 Java {expected}，当前为：{text.strip()}')
    print(f'Java：{text.splitlines()[0]}', flush=True)


def local_test_root(root):
    """只复用操作者明确指定的隔离服务器根，不改写其 EULA 或属性。"""
    root = root.resolve(strict=True)
    if (root / 'eula.txt').read_text(encoding='utf-8').splitlines().count('eula=true') != 1:
        raise ValueError('已有测试服必须明确包含 eula=true')
    properties = (root / 'server.properties').read_text(encoding='utf-8')
    entries = {}
    for line in properties.splitlines():
        line = line.lstrip()
        if not line or line.startswith(('#', '!')):
            continue
        match = re.fullmatch(r'([a-z0-9_.-]+)=(.*)', line)
        if not match or (len(line) - len(line.rstrip('\\'))) % 2:
            raise ValueError('已有测试服包含非标准属性行，不能安全复用')
        key, value = match.groups()
        if key in entries:
            raise ValueError(f'已有测试服属性重复：{key}')
        entries[key] = value
    for key, expected in {
        'server-ip': '127.0.0.1', 'server-port': '0', 'enable-rcon': 'false', 'enable-query': 'false',
        'management-server-enabled': 'false', 'enable-jmx-monitoring': 'false',
    }.items():
        if entries.get(key, 'false' if key.startswith(('management-', 'enable-jmx')) else None) != expected:
            raise ValueError(f'已有测试服必须配置 {key}={expected}')
    return root


class Console:
    def __init__(self, process, timeout):
        self.process = process
        self.timeout = timeout
        self.lines = []
        self.pending = queue.Queue()
        self.reader = threading.Thread(target=self.read, daemon=True)
        self.reader.start()

    def read(self):
        try:
            for line in self.process.stdout:
                line = line.rstrip()
                self.lines.append(line)
                self.pending.put(line)
        finally:
            self.pending.put(None)

    def send(self, *commands):
        self.process.stdin.write('\n'.join(commands) + '\n')
        self.process.stdin.flush()

    def expect(self, pattern, *, probe=None, timeout=None):
        pattern = re.compile(pattern)
        deadline = time.monotonic() + (self.timeout if timeout is None else timeout)
        next_probe = 0
        while (remaining := deadline - time.monotonic()) > 0:
            if probe is not None and time.monotonic() >= next_probe:
                self.send(probe)
                next_probe = time.monotonic() + 0.5
            try:
                line = self.pending.get(timeout=remaining if probe is None else min(remaining, 0.5))
            except queue.Empty:
                continue
            if line is None:
                raise RuntimeError(f'等待 {pattern.pattern} 时原版进程已退出')
            if LOAD_ERROR.search(line):
                raise RuntimeError(f'服务端资源加载失败：{line}')
            if pattern.search(line):
                print(f'通过：{line}', flush=True)
                return
        raise RuntimeError(f'等待服务端输出超时：{pattern.pattern}')

    def prove(self, condition, marker):
        self.expect(rf'\[Server\] {marker}$', probe=f'execute {condition} run say {marker}')

    def run_function(self, function):
        self.send(f'function {function}')
        name = re.escape(function)
        self.expect(rf"(?:Running function {name}|Executed \d+ command(?:s|\(s\))? from function '{name}')$")

    def stop(self):
        if self.process.poll() is None:
            try:
                self.send('stop')
                self.process.wait(timeout=45)
            except (OSError, subprocess.TimeoutExpired):
                self.process.kill()
                self.process.wait(timeout=10)
        self.reader.join(timeout=5)


def check_logs(lines):
    errors = [line for line in lines if LOAD_ERROR.search(line)]
    if errors:
        raise RuntimeError('发现资源加载错误：\n' + '\n'.join(errors))


def smoke_buttons(console, version):
    y = 245 if version in ('1.16.2', '1.19.4', '1.20.1') else 300
    position = f'0 {y} 0'
    console.send('forceload add 0 0')
    console.prove(f'if block {position} minecraft:air', 'YBIH_SMOKE_BUTTON_CHUNK')
    stand = '@e[type=minecraft:armor_stand,tag=ybih_smoke_button,limit=1]'
    advance = f'execute as {stand} at @s run function ybih:button/press_scan'
    console.send(f'setblock 0 {y - 1} 0 minecraft:stone')
    if version == '26.3':
        console.send(f'setblock {position} minecraft:poplar_button[face=floor]')
        console.prove(f'if block {position} minecraft:poplar_button[face=floor]', 'YBIH_SMOKE_OVERLAY_BLOCK')
    console.send(
        f'summon minecraft:armor_stand 0.5 {y} 0.5 '
        '{Marker:1b,NoGravity:1b,Tags:["ybih_smoke_button","ybih_new"]}',
    )
    if version == '26.3':
        # 杨木命令只存在于 26.3 覆盖层，直接观察真实方块对应的材质标签。
        console.prove(f'if entity {stand}', 'YBIH_SMOKE_OVERLAY_ENTITY')
        console.send(f'execute as {stand} at @s run function ybih:button/tag_material')
        console.prove('if entity @e[tag=ybih_smoke_button,tag=ybih_btn_poplar_button,tag=!ybih_unknown]',
                      'YBIH_SMOKE_OVERLAY')
        console.send(f'tag {stand} remove ybih_btn_poplar_button')
    console.send(f'tag {stand} add ybih_btn_oak_button',
                 f'setblock {position} minecraft:oak_button[face=floor,powered=true]',
                 f'tag {stand} add ybih_pressed', advance)
    pressed = '@e[tag=ybih_smoke_button,tag=ybih_pressed]'
    console.prove(f'if block {position} minecraft:oak_button[powered=true] if entity {pressed}',
                  'YBIH_SMOKE_BUTTON_LATCH')
    console.send(f'setblock {position} minecraft:oak_button[face=floor,powered=false]', advance)
    console.prove(f'if entity {stand} unless entity {pressed}', 'YBIH_SMOKE_BUTTON_RELEASE')
    console.send(f'tag {stand} add ybih_pressed',
                 f'setblock {position} minecraft:stone_button[face=floor,powered=true]', advance)
    console.prove(f'if block {position} minecraft:stone_button[powered=true] if entity {stand} unless entity {pressed}',
                  'YBIH_SMOKE_BUTTON_REPLACED')


def smoke_server(java, jar, root, world, version, zip_name, timeout=120, universe=None):
    command = [java, '-Xms256M', '-Xmx1G', '-XX:ActiveProcessorCount=2', '-Dfile.encoding=UTF-8',
               '-jar', str(jar), 'nogui', '--world', world]
    if universe is not None:
        command += ['--universe', str(universe)]
    with subprocess.Popen(command, cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, encoding='utf-8', errors='replace') as process:
        console = Console(process, timeout)
        try:
            console.expect(rf'(?i)starting minecraft server version {re.escape(version)}(?:\s|$)', timeout=240)
            console.expect(r'Starting Minecraft server on 127\.0\.0\.1:')
            console.expect(r'\bDone \([^)]*\)!', timeout=240)
            listing = rf'data pack(?:s|\(s\))? enabled: .*\[file/{re.escape(zip_name)}(?: \(world\))?\]'
            console.send('datapack list enabled')
            console.expect(listing)

            # 初次加载应由 minecraft:load 标签创建并初始化记分板。
            console.prove('if score #state ybih.config matches 0', 'YBIH_SMOKE_LOAD')
            console.send('scoreboard players set #dyn_round ybih.config -977')
            console.prove('if score #dyn_round ybih.config matches -1', 'YBIH_SMOKE_TICK')
            console.run_function(BOOK_FUNCTION)
            console.run_function(GIVE_FUNCTION)

            smoke_buttons(console, version)

            # 先证明确实改过状态，再验证 reload 恢复它；避免用旧初始化值误判。
            console.send('scoreboard players set #state ybih.config -1')
            console.prove('if score #state ybih.config matches -1', 'YBIH_SMOKE_RELOAD_ARMED')
            console.send('reload')
            console.prove('if score #state ybih.config matches 0', 'YBIH_SMOKE_RELOAD')
            console.send('datapack list enabled')
            console.expect(listing)
        except Exception:
            console.stop()
            print('\n'.join(console.lines[-120:]), file=sys.stderr)
            raise
        finally:
            console.stop()
        if process.returncode != 0:
            raise RuntimeError(f'原版服务端未正常结束：{process.returncode}')
        check_logs(console.lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--version', required=True, choices=PACKS, help='精确的 Minecraft 正式版本')
    parser.add_argument('--dist', type=Path, default=Path('dist'), help='已构建并校验的 ZIP 目录')
    parser.add_argument('--java', default='java', help='Java 可执行程序或绝对路径')
    parser.add_argument('--server-jar', type=Path, help='已有的官方 JAR；仍须通过在线官方摘要校验')
    approval = parser.add_mutually_exclusive_group(required=True)
    approval.add_argument('--accept-eula', action='store_true', help=f'明确同意 Minecraft EULA：{EULA}')
    approval.add_argument('--existing-eula-root', type=Path,
                          help='只复用明确指定、已同意 EULA 的空闲专用测试服根；世界仍新建在临时目录')
    args = parser.parse_args()
    try:
        source = (args.dist / f'{PACKS[args.version]}.zip').resolve(strict=True)
        java = shutil.which(args.java)
        if java is None:
            raise ValueError(f'找不到 Java 可执行程序：{args.java}')
        java = str(Path(java).resolve(strict=True))
        java_major, download = official_server(args.version)
        check_java(java, java_major)
        with tempfile.TemporaryDirectory(prefix='ybih-smoke-') as directory:
            temporary = Path(directory)
            root = local_test_root(args.existing_eula_root) if args.existing_eula_root else temporary
            jar = select_jar(download, args.server_jar, temporary)
            world = 'smoke-world'
            universe = temporary if args.existing_eula_root else None
            datapacks = temporary / world / 'datapacks'
            datapacks.mkdir(parents=True)
            shutil.copyfile(source, datapacks / source.name)
            with source.open('rb') as stream:
                print(f'原样 ZIP {source.name}，SHA-256 {hashlib.file_digest(stream, "sha256").hexdigest()}',
                      flush=True)
            if args.accept_eula:
                (root / 'eula.txt').write_text('eula=true\n', encoding='ascii')
                (root / 'server.properties').write_text(
                    'server-ip=127.0.0.1\nserver-port=0\nonline-mode=true\nwhite-list=true\n'
                    'enable-rcon=false\nenable-query=false\nmanagement-server-enabled=false\n'
                    'level-type=minecraft:flat\nlevel-seed=51799\ngenerate-structures=false\n'
                    'view-distance=3\nsimulation-distance=3\npause-when-empty-seconds=-1\n', encoding='ascii',
                )
            smoke_server(java, jar, root, world, args.version, source.name, universe=universe)
    except (KeyError, OSError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        print(f'原版冒烟失败：{error}', file=sys.stderr)
        return 1
    print(f'{args.version} 原版冒烟通过。', flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())

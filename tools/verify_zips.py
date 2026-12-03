#!/usr/bin/env python3
"""校验 dist/ 的预期 ZIP、CRC、各版本的核心入口及产物新鲜度。

用法：python3 tools/verify_zips.py（需要 Node.js 读取构建器的产物清单）。
构建和校验均成功后，才可使用 dist/ 中的整套产物。
"""

import datetime
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile
import zlib

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
SOURCE_DIRS = [ROOT / 'src', ROOT / 'tools']
FUNCTION_DIRS = {'function', 'functions'}


def stamp(mtime):
    return datetime.datetime.fromtimestamp(mtime).strftime('%Y-%m-%d %H:%M:%S')


def artifact_specs():
    result = subprocess.run(
        ['node', str(ROOT / 'tools' / 'build.mjs'), '--list-artifacts'],
        check=False, capture_output=True, encoding='utf-8', errors='replace',
    )
    if result.returncode:
        raise ValueError(f'无法读取构建清单：{result.stderr.strip() or result.returncode}')
    specs = json.loads(result.stdout)
    if not isinstance(specs, list) or not specs:
        raise ValueError('构建清单没有声明任何产物')
    expected = {}
    for spec in specs:
        name, dirs = spec['name'], spec['functionDirs']
        if (not isinstance(name, str) or Path(name).name != name or not name.endswith('.zip')
                or name in expected or not isinstance(dirs, list) or not dirs
                or not set(dirs) <= FUNCTION_DIRS):
            raise ValueError(f'构建清单包含无效条目：{spec}')
        expected[name] = set(dirs)
    return expected


def newest_source():
    """返回两个输入目录下最近一次修改的（路径, mtime）。"""
    newest = None
    for source_dir in SOURCE_DIRS:
        if not source_dir.is_dir():
            raise OSError(f'找不到源目录 {source_dir.name}/')
        def raise_walk_error(error):
            raise error

        for dirpath, dirnames, filenames in os.walk(source_dir, onerror=raise_walk_error):
            if '__pycache__' in dirnames:
                dirnames.remove('__pycache__')
            for name in filenames:
                path = Path(dirpath) / name
                mtime = path.stat().st_mtime
                if newest is None or mtime > newest[1]:
                    newest = (path, mtime)
    if newest is None:
        raise OSError('src/ 与 tools/ 中没有源文件')
    return newest


def verify_zip(path, dirs, src_newest, errors):
    name = path.name
    if not path.is_file():
        errors.append(f'缺少产物：{name}')
        return

    try:
        with zipfile.ZipFile(path) as archive:
            bad = archive.testzip()
            if bad is not None:
                errors.append(f'{name} CRC 损坏：{bad}')
            entries = {entry.filename: entry for entry in archive.infolist()}
            if len(entries) != len(archive.infolist()):
                errors.append(f'{name} 包含重复条目')

            def required_file(entry):
                info = entries.get(entry)
                if info is None or info.is_dir() or not info.file_size:
                    errors.append(f'{name} 缺少非空文件：{entry}')
                    return None
                if entry == bad:
                    return None
                return archive.read(info).decode('utf-8')

            def required_json(entry, field, predicate):
                text = required_file(entry)
                if text is None:
                    return
                try:
                    data = json.loads(text)
                except json.JSONDecodeError as error:
                    errors.append(f'{name} 中 {entry} 不是合法 JSON：{error}')
                    return
                if not isinstance(data, dict) or not predicate(data.get(field)):
                    errors.append(f'{name} 中 {entry} 的 {field} 内容不符合预期')

            required_json('pack.mcmeta', 'pack', lambda pack: isinstance(pack, dict) and bool(pack))
            for folder in sorted(dirs):
                for entry in ('load', 'tick'):
                    required_json(
                        f'data/minecraft/tags/{folder}/{entry}.json', 'values',
                        lambda values: isinstance(values, list) and f'ybih:{entry}' in values,
                    )
                    function_path = f'data/ybih/{folder}/{entry}.mcfunction'
                    text = required_file(function_path)
                    if text is not None and not any(
                        line.strip() and not line.lstrip().startswith('#') for line in text.splitlines()
                    ):
                        errors.append(f'{name} 中 {function_path} 没有可执行命令')

            for folder in sorted(FUNCTION_DIRS - dirs):
                for prefix in (f'data/minecraft/tags/{folder}/', f'data/ybih/{folder}/'):
                    if any(entry == prefix.rstrip('/') or entry.startswith(prefix) for entry in entries):
                        errors.append(f'{name} 含有本版本不使用的目录：{prefix}')

            print(f"{name}: {len(entries)} 条目, {path.stat().st_size} 字节, CRC {'OK' if bad is None else 'BAD'}")

        mtime = path.stat().st_mtime
        if src_newest is not None and mtime < src_newest[1]:
            source, source_mtime = src_newest
            errors.append(
                f'{name} 比源文件旧（产物 {stamp(mtime)} < 源 {source.relative_to(ROOT)} '
                f'{stamp(source_mtime)}）—— 请重新运行 node tools/build.mjs'
            )
    except (OSError, ValueError, RuntimeError, EOFError, zipfile.BadZipFile, zlib.error) as error:
        errors.append(f'{name} 无法读取 ZIP 或核心入口：{error}')


def main():
    try:
        expected = artifact_specs()
    except (OSError, ValueError, TypeError, KeyError) as error:
        print(f'校验失败：{error}', file=sys.stderr)
        return 1

    errors = []
    src_newest = None
    try:
        src_newest = newest_source()
        source, mtime = src_newest
        print(f'源文件最新改动：{source.relative_to(ROOT)}（{stamp(mtime)}）')
    except OSError as error:
        errors.append(f'读不到源文件，无法比较新鲜度：{error}')

    for name, dirs in expected.items():
        verify_zip(DIST / name, dirs, src_newest, errors)

    try:
        extra = sorted(path.name for path in DIST.iterdir() if path.name not in expected)
        if extra:
            errors.append(f'dist/ 里有非预期条目：{", ".join(extra)}')
    except OSError as error:
        errors.append(f'无法读取 dist/：{error}')

    if errors:
        print('\n校验失败：', file=sys.stderr)
        for error in errors:
            print(f'  - {error}', file=sys.stderr)
        return 1
    print('\n全部通过。')
    return 0


if __name__ == '__main__':
    sys.exit(main())

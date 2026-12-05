#!/usr/bin/env python3
"""校验 dist/ 的预期 ZIP、CRC、各版本的核心入口及产物新鲜度。

用法：python3 tools/verify_zips.py（需要 Node.js 读取构建器的产物清单）。
构建和校验均成功后，才可使用 dist/ 中的整套产物。
"""

import datetime
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import zipfile
import zlib

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
SOURCE_DIRS = [ROOT / 'src', ROOT / 'tools']
FUNCTION_DIRS = {'function', 'functions'}
RESOURCE_PATH = re.compile(r'data/(?:[a-z0-9_.-]+/)*[a-z0-9_.-]+\.(?:json|mcfunction)')
OVERLAY_DIR = re.compile(r'[a-z0-9_][a-z0-9_.-]*')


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
        name, dirs, seating = spec['name'], spec['functionDirs'], spec['seating']
        if (not isinstance(name, str) or Path(name).name != name or not name.endswith('.zip')
                or name in expected or not isinstance(dirs, list) or not dirs
                or not set(dirs) <= FUNCTION_DIRS or not isinstance(seating, bool)):
            raise ValueError(f'构建清单包含无效条目：{spec}')
        expected[name] = (set(dirs), seating, read_contract(spec))
    return expected


def read_contract(spec):
    name = spec['name']
    metadata, resources = spec['metadata'], spec['resources']
    overlays = spec.get('overlays', [])
    if not isinstance(metadata, dict) or not metadata or not isinstance(overlays, list):
        raise ValueError(f'{name} 的包元数据契约无效')
    overlay_dirs = [value['directory'] for value in overlays]
    if any(not isinstance(directory, str) or not OVERLAY_DIR.fullmatch(directory) or directory == 'data'
           for directory in overlay_dirs) or len(set(overlay_dirs)) != len(overlay_dirs):
        raise ValueError(f'{name} 的覆盖层目录无效或重复')
    roles_expected = {'base', 'legacy', 'modern'} if overlays else {'base'}
    if not isinstance(resources, list) or len(resources) != len(roles_expected):
        raise ValueError(f'{name} 的资源角色数量不符')
    roles = {resource['role']: resource for resource in resources}
    if roles.keys() != roles_expected or roles['base']['directory'] != '' or set(overlay_dirs) != {
        resource['directory'] for role, resource in roles.items() if role != 'base'
    }:
        raise ValueError(f'{name} 的资源角色与覆盖层目录不匹配')
    for role, resource in roles.items():
        advancements = resource['advancements']
        criteria = ['used'] if role == 'legacy' else ['placed', 'used']
        if not isinstance(advancements, list) or sorted(adv['criterion'] for adv in advancements) != sorted(
                criteria * len(spec['functionDirs'])):
            raise ValueError(f'{name} 的 {role} 按钮进度契约不完整')
        if len({adv['path'] for adv in advancements}) != len(advancements):
            raise ValueError(f'{name} 的 {role} 按钮进度路径重复')
        for adv in advancements:
            for field, suffix in (('path', '.json'), ('callback', '.mcfunction')):
                path = adv[field]
                if (not isinstance(path, str) or not RESOURCE_PATH.fullmatch(path) or not path.endswith(suffix)
                        or any(part in ('.', '..') for part in path.split('/'))):
                    raise ValueError(f'{name} 的 {role} 进度资源路径无效：{path}')
            if (not isinstance(adv['trigger'], str) or not adv['trigger'].startswith('minecraft:')
                    or not isinstance(adv['reward'], str) or not adv['reward'].startswith('ybih:')
                    or not isinstance(adv['location'], (list, dict, type(None)))):
                raise ValueError(f'{name} 的 {role} 进度绑定契约无效')
        added = resource.get('addedButtons', [])
        if not isinstance(added, list) or any(not isinstance(block, str) or not re.fullmatch(
                r'minecraft:[a-z0-9_]+_button', block) for block in added):
            raise ValueError(f'{name} 的 {role} 新增按钮标识无效')
    return metadata, overlays, roles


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


def verify_zip(path, dirs, seating, contract, src_newest, errors):
    name = path.name
    if not path.is_file():
        errors.append(f'缺少产物：{name}')
        return

    try:
        with path.open('rb') as stream, zipfile.ZipFile(stream) as archive:
            bad = archive.testzip()
            if bad is not None:
                errors.append(f'{name} CRC 损坏：{bad}')
            entries = {entry.filename: entry for entry in archive.infolist()}
            if len(entries) != len(archive.infolist()):
                errors.append(f'{name} 包含重复条目')
            for info in archive.infolist():
                method = zipfile.ZIP_STORED if info.is_dir() else zipfile.ZIP_DEFLATED
                stream.seek(info.header_offset)
                header = stream.read(30)
                if len(header) != 30 or header[:4] != b'PK\x03\x04':
                    errors.append(f'{name} 中 {info.filename} 的本地 ZIP 头无效')
                    continue
                local_method, = struct.unpack_from('<H', header, 8)
                local_crc, local_compressed, local_size = struct.unpack_from('<III', header, 14)
                if (info.compress_type != method or local_method != method or
                        (local_crc, local_compressed, local_size) != (info.CRC, info.compress_size, info.file_size) or
                        (info.is_dir() and any((local_crc, local_compressed, local_size)))):
                    errors.append(f'{name} 中 {info.filename} 的 ZIP 压缩方法或长度不符合预期')

            def required_file(entry):
                info = entries.get(entry)
                if info is None or info.is_dir() or not info.file_size:
                    errors.append(f'{name} 缺少非空文件：{entry}')
                    return None
                if entry == bad:
                    return None
                return archive.read(info).decode('utf-8')

            def required_json(entry, field, predicate):
                if entry not in parsed:
                    text = required_file(entry)
                    parsed[entry] = unreadable
                    if text is not None:
                        try:
                            parsed[entry] = json.loads(text)
                        except json.JSONDecodeError as error:
                            errors.append(f'{name} 中 {entry} 不是合法 JSON：{error}')
                data = parsed[entry]
                if data is unreadable:
                    return
                if not isinstance(data, dict) or not predicate(data.get(field)):
                    errors.append(f'{name} 中 {entry} 的 {field} 内容不符合预期')

            parsed, unreadable = {}, object()
            metadata, overlays, roles = contract
            required_json('pack.mcmeta', 'pack', lambda pack: isinstance(pack, dict)
                          and isinstance(pack.get('description'), str) and bool(pack['description'])
                          and json.dumps({key: value for key, value in pack.items() if key != 'description'},
                                         sort_keys=True) == json.dumps(metadata, sort_keys=True))
            expected_overlays = {'entries': overlays} if overlays else None
            required_json('pack.mcmeta', 'overlays', lambda value: value == expected_overlays)

            for role, resource in roles.items():
                prefix = f"{resource['directory']}/" if resource['directory'] else ''
                for adv in resource['advancements']:
                    filename = prefix + adv['path']

                    def matches(criteria):
                        criterion = criteria.get(adv['criterion']) if isinstance(criteria, dict) else None
                        if not isinstance(criterion, dict) or criterion.get('trigger') != adv['trigger']:
                            return False
                        conditions = criterion.get('conditions', {})
                        return (isinstance(conditions, dict) and json.dumps(conditions.get('location'), sort_keys=True)
                                == json.dumps(adv['location'], sort_keys=True))

                    required_json(filename, 'criteria', matches)
                    required_json(filename, 'rewards', lambda value: isinstance(value, dict)
                                  and value.get('function') == adv['reward'])
                    callback = prefix + adv['callback']
                    if callback not in entries:
                        callback = adv['callback']
                    required_file(callback)

                added = resource.get('addedButtons', [])
                if added:
                    for folder in sorted(dirs):
                        give = required_file(f'{prefix}data/ybih/{folder}/player/give_buttons.mcfunction')
                        if give is not None:
                            for block in added:
                                if not re.search(rf'(?m)^\s*give @s {re.escape(block)}(?=[{{\[\s]|$)', give):
                                    errors.append(f'{name} 的 {role} 覆盖层缺少 {block} 发放命令')
            for folder in sorted(dirs):
                room_prefix = f'data/ybih/{folder}/room/'
                benches = required_file(room_prefix + 'benches.mcfunction')
                if benches is not None and ('summon minecraft:interaction ' in benches) != seating:
                    errors.append(f'{name} 中 {room_prefix}benches.mcfunction 的座位能力与版本不符')
                for entry in ('seat_tick', 'seat_click', 'seat_clear', 'seat_sweep', 'seat_sweep_one'):
                    filename = f'{room_prefix}{entry}.mcfunction'
                    if seating:
                        required_file(filename)
                    elif filename in entries:
                        errors.append(f'{name} 含不适用于旧版本的座位函数：{filename}')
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

    for name, (dirs, seating, contract) in expected.items():
        verify_zip(DIST / name, dirs, seating, contract, src_newest, errors)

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

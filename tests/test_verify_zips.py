import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile


MODULE = Path(__file__).resolve().parents[1] / 'tools' / 'verify_zips.py'
SPEC = importlib.util.spec_from_file_location('verify_zips', MODULE)
VERIFY = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(VERIFY)


def fixture_spec():
    location = [{'condition': 'minecraft:location_check', 'predicate': {'block': {'blocks': '#minecraft:buttons'}}}]
    base = []
    for kind, target, trigger in [('placed', 'on_place', 'placed_block'), ('used', 'on_use', 'any_block_use')]:
        base.append({
            'path': f'data/ybih/advancement/button_{kind}.json', 'criterion': kind,
            'trigger': f'minecraft:{trigger}', 'location': location,
            'reward': f'ybih:button/{target}', 'callback': f'data/ybih/function/button/{target}.mcfunction',
        })
    modern = [dict(adv, location={'type': 'minecraft:match_block', 'blocks': '#minecraft:buttons'}) for adv in base]
    return {
        'name': '测试.zip', 'functionDirs': ['function'], 'seating': False,
        'metadata': {'pack_format': 71, 'min_format': [71, 0], 'max_format': [130, 1]},
        'overlays': [
            {'directory': 'future-fixture', 'min_format': [130, 1], 'max_format': [130, 1]},
            {'directory': 'old-fixture', 'formats': [71, 81]},
        ],
        'resources': [
            {'role': 'modern', 'directory': 'future-fixture', 'advancements': modern,
             'addedButtons': ['minecraft:fixture_button']},
            {'role': 'base', 'directory': '', 'advancements': base},
            {'role': 'legacy', 'directory': 'old-fixture', 'advancements': [base[1]]},
        ],
    }


def fixture_files(spec):
    files = {
        'pack.mcmeta': {
            'pack': {'description': '测试数据包', **spec['metadata']},
            'overlays': {'entries': spec['overlays']},
        },
        'data/ybih/function/room/benches.mcfunction': 'say 普通长椅',
    }
    for entry in ('load', 'tick'):
        files[f'data/ybih/function/{entry}.mcfunction'] = f'say {entry}'
        files[f'data/minecraft/tags/function/{entry}.json'] = {'values': [f'ybih:{entry}']}
    for resource in spec['resources']:
        prefix = resource['directory'] + '/' if resource['directory'] else ''
        for adv in resource['advancements']:
            files[prefix + adv['path']] = {
                'criteria': {adv['criterion']: {
                    'trigger': adv['trigger'], 'conditions': {'location': adv['location']},
                }},
                'rewards': {'function': adv['reward']},
            }
            if not prefix:
                files[adv['callback']] = 'say 按钮入口'
        if resource['role'] == 'modern':
            files[prefix + 'data/ybih/function/player/give_buttons.mcfunction'] = 'give @s minecraft:fixture_button 1'
    return files


class VerifyZipTest(unittest.TestCase):
    def verify_fixture(self, edit=None, directory_method=zipfile.ZIP_STORED):
        spec = fixture_spec()
        files = fixture_files(spec)
        if edit is not None:
            edit(files)
        with tempfile.TemporaryDirectory(prefix='ybih-验包-') as directory:
            path = Path(directory) / spec['name']
            with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
                archive.writestr('data/', b'', compress_type=directory_method)
                for name, value in files.items():
                    archive.writestr(name, value if isinstance(value, str) else json.dumps(value))
            errors = []
            with contextlib.redirect_stdout(io.StringIO()):
                VERIFY.verify_zip(path, {'function'}, False, VERIFY.read_contract(spec), None, errors)
            return errors

    def test_按角色识别乱序清单且接受后续格式(self):
        self.assertEqual(self.verify_fixture(), [])

    def test_拒绝省略按压奖励(self):
        def edit(files):
            del files['data/ybih/advancement/button_used.json']['rewards']
        self.assertTrue(any('button_used.json' in error and 'rewards' in error for error in self.verify_fixture(edit)))

    def test_拒绝指向另一现存回调的放置奖励(self):
        def edit(files):
            files['data/ybih/advancement/button_placed.json']['rewards']['function'] = 'ybih:button/on_use'
        self.assertTrue(any('button_placed.json' in error and 'rewards' in error for error in self.verify_fixture(edit)))

    def test_拒绝覆盖层位置谓词与契约不符(self):
        def edit(files):
            filename = next(name for name in files if name.endswith('button_used.json') and name.startswith('old-fixture/'))
            files[filename]['criteria']['used']['conditions'] = {}
        self.assertTrue(any('old-fixture' in error and 'criteria' in error for error in self.verify_fixture(edit)))

    def test_拒绝压缩目录(self):
        self.assertTrue(any('data/' in error and 'ZIP 压缩方法' in error for error in
                            self.verify_fixture(directory_method=zipfile.ZIP_DEFLATED)))


if __name__ == '__main__':
    unittest.main()

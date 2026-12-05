import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import smoke_minecraft as smoke


class OfficialServerTests(unittest.TestCase):
    def test_checks_release_metadata_digest_and_id(self):
        metadata = json.dumps({'id': '26.3', 'type': 'release', 'javaVersion': {'majorVersion': 25},
                               'downloads': {'server': {'size': 1, 'sha1': '摘要'}}}).encode()
        release = {'id': '26.3', 'type': 'release', 'url': 'https://piston-meta.mojang.com/26.3.json',
                   'sha1': hashlib.sha1(metadata).hexdigest()}
        manifest = json.dumps({'versions': [release]}).encode()
        with patch.object(smoke, 'fetch', side_effect=[manifest, metadata]) as fetch:
            self.assertEqual(smoke.official_server('26.3'), (25, {'size': 1, 'sha1': '摘要'}))
            self.assertEqual(fetch.call_args.args[0], release['url'])
        with patch.object(smoke, 'fetch', side_effect=[manifest, metadata + b' ']):
            with self.assertRaisesRegex(ValueError, 'SHA-1'):
                smoke.official_server('26.3')

    def test_snapshot_cannot_replace_release(self):
        manifest = b'{"versions":[{"id":"26.3","type":"snapshot"}]}'
        with patch.object(smoke, 'fetch', return_value=manifest) as fetch:
            with self.assertRaisesRegex(ValueError, '不能用快照替代'):
                smoke.official_server('26.3')
            fetch.assert_called_once()

    def test_local_jar_requires_size_and_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            jar = root / '服务端.jar'
            jar.write_bytes(b'123')
            valid = {'size': 3, 'sha1': hashlib.sha1(b'123').hexdigest()}
            self.assertEqual(smoke.select_jar(valid, jar, root), jar.resolve())
            with self.assertRaisesRegex(ValueError, 'Mojang 声明不符'):
                smoke.select_jar({**valid, 'sha1': '错误摘要'}, jar, root)
            with self.assertRaisesRegex(ValueError, 'Mojang 声明不符'):
                smoke.select_jar({**valid, 'size': 4}, jar, root)

    def test_official_host_only(self):
        self.assertEqual(smoke.checked_url(smoke.MANIFEST), smoke.MANIFEST)
        for url in ('http://piston-meta.mojang.com/a', 'https://piston-meta.mojang.com.example.org/a',
                    'https://unsafe@piston-meta.mojang.com/a'):
            with self.subTest(url=url), self.assertRaises(ValueError):
                smoke.checked_url(url)


class SmokeSafetyTests(unittest.TestCase):
    def test_requires_explicit_eula_choice_before_any_network_access(self):
        with patch.object(sys, 'argv', ['smoke_minecraft.py', '--version', '26.3']), \
             patch.object(smoke, 'official_server') as network:
            with self.assertRaises(SystemExit) as error:
                smoke.main()
            self.assertEqual(error.exception.code, 2)
            network.assert_not_called()

    def test_existing_root_must_have_eula_and_loopback_without_rcon(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            eula = root / 'eula.txt'
            config = root / 'server.properties'
            good = ('server-ip=127.0.0.1\nserver-port=0\n'
                    'enable-rcon=false\nenable-query=false\n')
            eula.write_text('eula=false\n', encoding='ascii')
            config.write_text(good, encoding='ascii')
            with self.assertRaisesRegex(ValueError, 'eula=true'):
                smoke.local_test_root(root)
            eula.write_text('eula=true\n', encoding='ascii')
            self.assertEqual(smoke.local_test_root(root), root.resolve())
            config.write_text(good + 'server-ip=0.0.0.0\n', encoding='ascii')
            with self.assertRaisesRegex(ValueError, '重复'):
                smoke.local_test_root(root)
            config.write_text(good.replace('enable-rcon=false', 'enable-rcon=true'), encoding='ascii')
            with self.assertRaisesRegex(ValueError, 'enable-rcon=false'):
                smoke.local_test_root(root)

    def test_rejects_resource_errors_without_masking_following_lines(self):
        for line in ('[INFO]: Whilst parsing command on line 2',
                     '[ERROR]: Failed to load function ybih:load',
                     '[ERROR]: Parsing error loading custom advancement ybih:button_used',
                     "[ERROR]: Couldn't load tag ybih:press_buttons",
                     '[WARN]: Failed to execute reload'):
            with self.subTest(line=line), self.assertRaisesRegex(RuntimeError, '加载错误'):
                smoke.check_logs(['[INFO] 成功提示', line])


if __name__ == '__main__':
    unittest.main()

# SPDX-License-Identifier: AGPL-3.0-only
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import plistlib
import tempfile
import unittest
from unittest.mock import patch

spec = spec_from_file_location('apple', Path(__file__).parents[1] / 'scripts/check-apple-product.py')
apple = module_from_spec(spec)
spec.loader.exec_module(apple)


class AppleProductTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.app = Path(temp.name) / 'Velunivo.app'
        self.app.mkdir()
        self.binary = self.app / 'Velunivo'
        self.binary.write_bytes(b'fixture')
        self.binary.chmod(0o755)
        self.bundle = self.app / 'main.jsbundle'
        self.bundle.write_bytes(b'app')
        self.info = dict(CFBundleIdentifier='app.velunivo.mobile', CFBundleShortVersionString='2.11.5',
                         CFBundleVersion='179', DTPlatformName='iphonesimulator', CFBundleExecutable='Velunivo')
        lipo = patch.object(apple.subprocess, 'check_output', return_value='arm64\n')
        self.arches = lipo.start()
        self.addCleanup(lipo.stop)

    def verify(self, platform='iphonesimulator', development=False):
        (self.app / 'Info.plist').write_bytes(plistlib.dumps(self.info, fmt=plistlib.FMT_BINARY))
        apple.check_product(self.app, platform, '2.11.5', '179', development)

    def test_device_and_simulator_are_distinct(self):
        self.verify()
        self.arches.assert_called_once_with(['xcrun', 'lipo', '-archs', str(self.binary)], text=True)
        with self.assertRaisesRegex(ValueError, 'DTPlatformName'):
            self.verify('iphoneos')
        self.info['DTPlatformName'] = 'iphoneos'
        self.verify('iphoneos')
        (self.app / 'embedded.mobileprovision').touch()
        with self.assertRaisesRegex(ValueError, 'provisioning'):
            self.verify('iphoneos')

    def test_wrong_identity_or_architecture(self):
        for key in ('CFBundleIdentifier', 'CFBundleShortVersionString', 'CFBundleVersion'):
            with self.subTest(key), patch.dict(self.info, {key: 'wrong'}), self.assertRaisesRegex(ValueError, key):
                self.verify()
        self.arches.return_value = 'x86_64 arm64e'
        with self.assertRaisesRegex(ValueError, 'arm64'):
            self.verify()

    def test_only_debug_client_can_omit_bundle(self):
        self.bundle.write_bytes(b'')
        with self.assertRaisesRegex(ValueError, 'bundled'):
            self.verify()
        self.bundle.unlink()
        self.verify(development=True)
        self.binary.chmod(0o644)
        with self.assertRaisesRegex(ValueError, 'execute bit'):
            self.verify(development=True)

# SPDX-License-Identifier: AGPL-3.0-only
"""Validate the built app before it is wrapped as an IPA or simulator zip."""
import argparse
import os
from pathlib import Path
import plistlib
import subprocess


def check_product(app, platform, version, build, development):
    info = plistlib.loads((app / 'Info.plist').read_bytes())
    expected = {
        'CFBundleIdentifier': 'app.velunivo.mobile',
        'CFBundleShortVersionString': version,
        'CFBundleVersion': build,
        'DTPlatformName': platform,
    }
    for key, value in expected.items():
        if not value or info.get(key) != value:
            raise ValueError(f'Unexpected {key}: {info.get(key)!r}, expected {value!r}')

    binary = app / info['CFBundleExecutable']
    if binary.parent != app or not binary.is_file() or not os.access(binary, os.X_OK):
        raise ValueError('Missing app executable or execute bit')
    arches = subprocess.check_output(['xcrun', 'lipo', '-archs', str(binary)], text=True).split()
    if 'arm64' not in arches:
        raise ValueError('The app executable needs an arm64 slice')
    if not development:
        bundle = app / 'main.jsbundle'
        if not bundle.is_file() or not bundle.stat().st_size:
            raise ValueError('Missing bundled application code')
    if platform == 'iphoneos' and (app / 'embedded.mobileprovision').exists():
        raise ValueError('Unexpected provisioning profile in the unsigned build')
    print(f'Checked {platform} {version} ({build}), architectures: {", ".join(arches)}')


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('platform', choices=['iphoneos', 'iphonesimulator'])
    args.add_argument('app', type=Path)
    params = args.parse_args()
    check_product(params.app, params.platform, os.environ['APP_VERSION'],
                  os.environ['BUILD_NUMBER'], os.environ.get('APP_DEVELOPMENT_BUILD') == '1')

// SPDX-License-Identifier: AGPL-3.0-only
const {withFinalizedMod} = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');
const plist = require('@expo/plist').default;

// Let the SDK own target generation and embedding. Specialize its controller
// only after the share and widget targets have both been generated.
function prepareShareExtension(iosDirectory, github) {
  const target = path.join(iosDirectory,'expo-sharing-extension');
  const controller = path.join(target,'ShareIntoViewController.swift');
  const infoPath = path.join(target,'Info.plist');
  const info = plist.parse(fs.readFileSync(infoPath,'utf8'));
  if (info.NSExtension?.NSExtensionPointIdentifier !== 'com.apple.share-services' ||
      info.MainTargetUrlScheme !== 'velunivo' || info.AppGroupId !== 'group.app.velunivo.mobile')
    throw new Error('Review the expo-sharing target settings before packaging.');
  info.CFBundleDisplayName = 'Velunivo';
  fs.writeFileSync(infoPath,plist.build(info));
  const template = fs.readFileSync(require.resolve('expo-sharing/package.json').replace(
    /package\.json$/, 'plugin/template-files/ios/ShareIntoViewController.swift'), 'utf8');
  // Keep the installed Expo SDK handoff only for the existing GitHub/sideload
  // target. A store target uses extensionContext and the supported inbox.
  let sdkOpen = '';
  if (github) {
    const opener = template.match(/  private func openURL\(_ url: URL\) \{[\s\S]*?\n  \}/)?.[0];
    if (!opener?.includes('completionHandler: nil')) throw new Error('Review updated Expo share handoff.');
    sdkOpen = opener.replace('openURL(_ url: URL)', 'openURL(_ url: URL, result: @escaping @Sendable (Bool) -> Void)')
      .replace('completionHandler: nil)', 'completionHandler: result)\n        return')
      .replace(/\n  \}$/, '\n    result(false)\n  }');
  }
  const source = fs.readFileSync(require.resolve('../native/MapShareViewController.swift'),'utf8');
  const output = source.replace('// EXPO_SHARE_DISPATCH', github ?
    'openURL(url, result: result)' : 'result(false)').replace('// EXPO_SHARE_ADAPTER', sdkOpen);
  fs.writeFileSync(controller,output);
}
module.exports = config => withFinalizedMod(config, ['ios', async config => {
  prepareShareExtension(config.modRequest.platformProjectRoot, process.env.VELUNIVO_IOS_DISTRIBUTION !== 'store');
  return config;
}]);
module.exports.prepareShareExtension = prepareShareExtension;

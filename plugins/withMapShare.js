// SPDX-License-Identifier: AGPL-3.0-only
const {withFinalizedMod, withXcodeProject} = require('@expo/config-plugins');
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
// Expo SDK 57 uses node-xcode's path-only file lookup. Both extensions
// have a group-relative Info.plist, but Xcode requires one parent per ID.
function separateExtensionPlists(project) {
  const files = project.pbxFileReferenceSection();
  function plistChild(target) {
    const group = project.pbxGroupByName(target);
    if (!group) throw new Error(`Missing ${target} group. Check the Expo extension plugin order.`);
    return group.children.find(child => /^"?Info\.plist"?$/.test(files[child.value]?.path));
  }
  const share = plistChild('expo-sharing-extension');
  const widget = plistChild('ExpoWidgetsTarget');
  if (!share || !widget || share.value !== widget.value) return;

  const id = project.generateUuid();
  files[id] = {...files[share.value]};
  files[id + '_comment'] = files[share.value + '_comment'] || 'Info.plist';
  share.value = id;
}

module.exports = config => {
  // Expo runs the last registered Xcode mod first. Keep this plugin before
  // both generators in app.json so it receives their completed groups.
  config = withXcodeProject(config, mod => {
    separateExtensionPlists(mod.modResults);
    // React Native 0.86 installs compiler and linker wrappers project-wide.
    // The standalone share extension has no Pods xcconfig, so the inherited
    // ${PODS_ROOT}/../../node_modules path resolves from the filesystem root.
    const iosRoot = mod.modRequest.platformProjectRoot;
    const reactNative = path.dirname(require.resolve('react-native/package.json', {paths:[iosRoot]}));
    const relative = path.relative(iosRoot, reactNative);
    mod.modResults.updateBuildProperty('REACT_NATIVE_PATH',
      JSON.stringify(`$(SRCROOT)/${relative}`), undefined, 'expo-sharing-extension');
    return mod;
  });
  return withFinalizedMod(config, ['ios', async mod => {
    prepareShareExtension(mod.modRequest.platformProjectRoot, process.env.VELUNIVO_IOS_DISTRIBUTION !== 'store');
    return mod;
  }]);
};
module.exports.prepareShareExtension = prepareShareExtension;

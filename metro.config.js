// SPDX-License-Identifier: AGPL-3.0-only
const {getDefaultConfig} = require('expo/metro-config');
const path = require('node:path');
const metroCacheVersion = require('./scripts/metro-cache-version.cjs');
const config = getDefaultConfig(__dirname);
config.cacheVersion = metroCacheVersion(config.cacheVersion, require('./package.json').version, process.env);
config.resolver.resolveRequest = (context, name, platform) =>
  platform === 'web' && name === '@react-native-async-storage/async-storage'
    ? {type: 'sourceFile', filePath: path.resolve(__dirname, 'src/services/webAsyncStorage.ts')}
    : context.resolveRequest(context, name, platform);
module.exports = config;

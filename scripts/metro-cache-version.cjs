// SPDX-License-Identifier: AGPL-3.0-only
const {createHash} = require('node:crypto');

// Expo inlines EXPO_PUBLIC_* expressions in transformed modules. Two revisions
// can have the same module source and a different release or service address.
module.exports = function metroCacheVersion(base, version, env) {
  const values = Object.keys(env)
    .filter(key => key.startsWith('EXPO_PUBLIC_'))
    .sort()
    .map(key => [key, env[key]]);
  const identity = createHash('sha256').update(JSON.stringify([version, values])).digest('hex');
  return `${base}:velunivo:${identity}`;
};

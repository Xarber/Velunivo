// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import key from '../scripts/metro-cache-version.cjs';

test('release, commit, public services and Metro changes cannot reuse stale inlined transforms', () => {
  const env = {EXPO_PUBLIC_APP_VERSION: '2.11.6', EXPO_PUBLIC_COMMIT_SHA: 'new', EXPO_PUBLIC_PEER_HOST: 'localhost'};
  const current = key('base', '2.11.6', env);
  for (const name of Object.keys(env)) {
    assert.notEqual(current, key('base', '2.11.6', {...env, [name]: 'older'}));
  }
  assert.notEqual(current, key('base', '2.11.5', env));
  assert.notEqual(current, key('new', '2.11.6', env));
  assert.notEqual(current, key('base', '2.11.6', {}));
  assert.doesNotMatch(current, /localhost|new|2\.11\.6/);
  const reordered = Object.fromEntries(Object.entries(env).reverse());
  assert.equal(current, key('base', '2.11.6', {...reordered, PRIVATE_VALUE: 'ignored', TMPDIR: '/tmp'}));
});

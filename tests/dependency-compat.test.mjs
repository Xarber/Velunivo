// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
test('Expo Router decodes ride links with repeated stops, escaped names and incomplete input', () => {
  const query = createRequire(require.resolve('expo-router/package.json'))('query-string');
  const stops = ['Città + park', 'Ångström', 'Via/123?'];
  assert.deepEqual(query.parse(query.stringify({ stops })).stops, stops);
  assert.equal(query.parse('to=Via%20Roma&from=50%').from, '50%');
  assert.equal(query.parse('ride=one+two').ride, 'one two');
});
test('native project configuration can read and write structured Apple property lists', () => {
  const plist = createRequire(require.resolve('xcode'))('simple-plist');
  const info = { UIBackgroundModes: ['location', 'bluetooth-central'], version: 1, locked: false, text: 'Ride & bike' };
  assert.deepEqual(plist.parse(plist.stringify(info)), info);
});

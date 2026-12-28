// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {APP_VERSION, buildRecord} from '../src/core/appVersion';
test('unverified versions never claim release status or a date', () => {
  assert.deepEqual(buildRecord(APP_VERSION, {}), {channel: 'development'});
  assert.deepEqual(buildRecord('2.1.1', {}), {channel: 'recorded'});
  assert.deepEqual(buildRecord('constructor', {archive: {}}), {channel: 'recorded'});
  const receipt = {channel: 'stable' as const, date: '2026-03-15'};
  assert.equal(buildRecord('1.2.3', {archive: {'1.2.3': receipt}}), receipt);
});

// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialWrite, readStartupData, stableRides, startupKeys} from '../src/core/startupData';
import type {RecordedRide} from '../src/core/recordings';

test('read the boot settings in one transaction and honor the keys, regardless of storage order', async () => {
  let calls = 0;
  const raw = await readStartupData({
    async multiGet(keys) {
      calls++;
      assert.deepEqual(keys, startupKeys);
      return keys.map((k) => [k, k === 'profile-v1' ? null : k] as const).reverse();
    },
  });
  assert.equal(calls, 1);
  assert.equal(raw.garage, 'vehicles-v1');
  assert.equal(raw.navigation, 'navigation-v1');
  assert.equal(raw.places, 'places-v1');
  assert.equal(raw.legacyProfile, null);
  await assert.rejects(readStartupData({multiGet: async () => [['vehicles-v1', null]]}), /Incomplete/);
  await assert.rejects(
    readStartupData({
      multiGet: async () => {
        throw new Error('Failure');
      },
    }),
    /Failure/
  );
});

test('skip unchanged startup data once, persist migrations, do not drop a later revert', () => {
  const originals = {garage: '{"id":1}', navigation: null, places: '[]'};
  assert.equal(initialWrite(originals, 'garage', {id: 1}), null);
  assert.equal(initialWrite(originals, 'navigation', {}), '{}');
  assert.equal(initialWrite(originals, 'places', [2]), '[2]');
  assert.deepEqual(originals, {});
  assert.equal(initialWrite(originals, 'places', []), '[]');
  assert.equal(initialWrite(originals, 'garage', {id: 2}), '{"id":2}');
  assert.equal(initialWrite(originals, 'garage', {id: 1}), '{"id":1}');
});

test('unchanged history shares its array, replacing an item or changing the order wakes consumers', () => {
  const original = [{id: 'one'}, {id: 'two'}] as RecordedRide[];
  assert.equal(stableRides(original, original.slice()), original);
  for (const rows of [[], [original[0]], [{...original[0]}, original[1]], original.slice().reverse()]) {
    assert.equal(stableRides(original, rows), rows);
  }
});

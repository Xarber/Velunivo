// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {logPrefix, logSweeper, savedLogKeys} from '../src/core/logRetention';
import {LOG_RETENTION_MS} from '../src/core/logArchive';

test('purging only deletes expired log segments, never unrelated keys or an empty list', async () => {
  const now = 1700000000000;
  const old = logPrefix + (now - LOG_RETENTION_MS - 1) + '-id:0',
    current = logPrefix + (now - LOG_RETENTION_MS) + '-a:123';
  let keys = ['rides-v1', logPrefix + 'broken', old, current];
  const removed: string[][] = [];
  const store = {
    getAllKeys: async () => keys,
    multiRemove: async (values: string[]) => {
      removed.push(values);
      keys = keys.filter((k) => !values.includes(k));
    },
  };
  assert.deepEqual(await savedLogKeys(store, now), [current]);
  assert.deepEqual(await savedLogKeys(store, now), [current]);
  assert.deepEqual(removed, [[old]]);
});

test('the initial and foreground sweeps coalesce, retry after failure and detect a clock reset', async (t) => {
  t.mock.timers.enable({apis: ['setTimeout']});
  let reads = 0,
    now = 1700000000000;
  const schedule = logSweeper(
    {
      getAllKeys: async () => {
        if (++reads === 1) throw Error('busy');
        return [];
      },
      multiRemove: async () => {},
    },
    () => now
  );
  const settle = async () => {
    t.mock.timers.tick(3100);
    await new Promise<void>((resolve) => setImmediate(resolve));
  };
  schedule();
  schedule();
  assert.equal(reads, 0);
  await settle();
  assert.equal(reads, 1);
  schedule();
  await settle();
  assert.equal(reads, 2);
  schedule();
  await settle();
  assert.equal(reads, 2);
  now += 3600000;
  schedule();
  await settle();
  assert.equal(reads, 3);
  now -= 100000;
  schedule();
  await settle();
  assert.equal(reads, 4);
});

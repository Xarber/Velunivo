// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRouteArchive} from '../src/core/routeArchive';
import type {Route} from '../src/core/types';

const index = 'route-library-ids-v2',
  key = (id: string) => 'route-library-v2:' + id;
function route(id: string): Route {
  return {
    id,
    name: 'Sample ' + id,
    kind: 'track',
    steps: [],
    coordinates: [
      [12, 41],
      [12.001, 41],
    ],
    details: {},
    source: 'gpx',
    warnings: [],
  };
}
function fixture(count: number) {
  const ids = Array.from({length: count}, (_, i) => 'r' + i);
  const data = new Map<string, string>(ids.map((id) => [key(id), JSON.stringify(route(id))]));
  if (count) data.set(index, JSON.stringify(ids));
  const reads: string[][] = [],
    notes: string[] = [];
  const storage = {
    async getItem(k: string) {
      return data.get(k) ?? null;
    },
    async multiGet(keys: string[]) {
      reads.push(keys);
      return keys
        .slice()
        .reverse()
        .map((k) => [k, data.get(k) ?? null] as const);
    },
    async setItem(k: string, v: string) {
      data.set(k, v);
    },
    async multiSet(pairs: [string, string][]) {
      for (const [k, v] of pairs) data.set(k, v);
    },
    async removeItem(k: string) {
      data.delete(k);
    },
  };
  const lib = createRouteArchive(
    storage,
    async (k, gone) => {
      notes.push((gone ? '-' : '+') + k);
    },
    () => 1001
  );
  return {lib, data, storage, notes, reads, ids};
}
test('no startup reads, three previews in index order and a full archive in bounded batches', async () => {
  const {lib, ids, reads} = fixture(713);
  assert.equal(reads.length, 0);
  const preview = await lib.previews();
  assert.equal(preview.count, 713);
  assert.deepEqual(
    preview.routes.map((r) => r.id),
    ids.slice(0, 3)
  );
  assert.deepEqual(reads, [ids.slice(0, 3).map(key)]);
  const all = await lib.load();
  assert.ok(reads.every((keys) => keys.length <= 12));
  assert.deepEqual(
    all.map((r) => r.id),
    ids
  );
});
test('a save before first Library visit preserves legacy routes, savedAt and order even during concurrent use', async () => {
  const {lib, notes, reads, data} = fixture(0);
  data.set('routes-v1', JSON.stringify([route('a'), route('b'), route('illustrative-track'), {}]));
  let events = 0;
  const stop = lib.subscribe(() => events++);
  const candidate = route('c');
  const [, all] = await Promise.all([lib.save(candidate), lib.load()]);
  assert.deepEqual(
    all.map((r) => r.id),
    ['c', 'a', 'b']
  );
  assert.equal(all[0].savedAt, 1001);
  assert.equal(candidate.savedAt, undefined);
  assert.ok(data.has('routes-v1'));
  await lib.save(route('b'));
  await lib.remove('a');
  assert.equal(reads.length, 1);
  assert.equal(data.has(key('a')), false);
  assert.deepEqual(notes, ['+route:c', '+route:b', '-route:a']);
  assert.equal(events, 3);
  stop();
  await lib.remove('b');
  assert.equal(events, 3);
  assert.deepEqual(
    (await lib.load()).map((r) => r.id),
    ['c']
  );
});
test('a migration failure keeps legacy data intact and the next request can retry', async () => {
  const {lib, storage, data} = fixture(0);
  const raw = JSON.stringify(Array.from({length: 25}, (_, i) => route(String(i))));
  data.set('routes-v1', raw);
  const batch = storage.multiSet;
  storage.multiSet = async (entries) => {
    if (entries[0][0] === key('12')) throw Error('interrupted');
    await batch(entries);
  };
  await assert.rejects(lib.load(), /interrupted/);
  assert.equal(data.has(index), false);
  assert.equal(data.get('routes-v1'), raw);
  storage.multiSet = batch;
  assert.equal((await lib.load()).length, 25);
  const fallback = fixture(0);
  assert.equal((await fallback.lib.load(raw)).length, 25);
});
test('malformed indices and incomplete reads never silently replace the route library', async () => {
  const {data, storage, lib} = fixture(0);
  assert.deepEqual(await lib.load(), []);
  data.set('routes-v1', '{}');
  await assert.rejects(lib.load());
  for (const value of ['bad', '{}', '[1]', '[""]']) {
    data.set(index, value);
    await assert.rejects(lib.save(route('b')));
    assert.equal(data.get(index), value);
    assert.equal(data.has(key('b')), false);
  }
  data.set(index, '["b"]');
  storage.multiGet = async () => [];
  await assert.rejects(lib.previews(), /Incomplete/);
  await assert.rejects(lib.save(route('illustrative-track')));
});
test('individual invalid records are skipped without erasure or empty preview gaps', async () => {
  const {data, lib} = fixture(6);
  data.set(key('r1'), 'invalid');
  data.set(key('r3'), JSON.stringify(route('r0')));
  data.delete(key('r0'));
  const page = await lib.previews();
  assert.equal(page.count, 3);
  assert.deepEqual(
    page.routes.map((r) => r.id),
    ['r2', 'r4', 'r5']
  );
  await lib.save(route('next'));
  assert.equal(data.get(key('r1')), 'invalid');
  assert.deepEqual(
    (await lib.load()).map((r) => r.id),
    ['next', 'r2', 'r4', 'r5']
  );
});

// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import type {LocationObject} from 'expo-location';
import {androidPositionSource, type SystemReceiver} from '../src/core/systemLocation';

function fix(age = 0) {
  return {
    timestamp: Date.now() - age,
    mocked: true,
    coords: {latitude: 45, longitude: 9, accuracy: 6},
  } as LocationObject;
}
function lab(play = false, register = true) {
  let probes = 0,
    expoWatches = 0,
    expoReads = 0,
    expoFailure = false;
  const watches: number[][] = [],
    stopped: number[] = [];
  const listeners = new Set<Parameters<SystemReceiver['addListener']>[1]>();
  const receiver: SystemReceiver = {
    async hasPlayServices() {
      probes++;
      return play;
    },
    async watch(id, interval, distance) {
      watches.push([id, interval, distance]);
      return register;
    },
    async remove(id) {
      stopped.push(id);
    },
    addListener(event, fn) {
      assert.equal(event, 'onLocation');
      listeners.add(fn);
      return {
        remove() {
          listeners.delete(fn);
        },
      };
    },
  };
  const emit = (id: number, point?: LocationObject) => listeners.forEach((f) => f({id, point}));
  const expo = {
    async watchPositionAsync() {
      expoWatches++;
      if (expoFailure) throw new Error('device settings');
      return {remove() {}};
    },
    async getCurrentPositionAsync() {
      expoReads++;
      if (expoFailure) throw new Error('device settings');
      return fix();
    },
  };
  const source = androidPositionSource(receiver, expo);
  return {
    source,
    expo,
    receiver,
    emit,
    listeners,
    watches,
    stopped,
    fail: () => {
      expoFailure = true;
    },
    counts: () => [probes, expoWatches, expoReads],
  };
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test('the standard client stays on Expo and coalesces simultaneous service checks', async () => {
  const f = lab(true);
  await Promise.all([f.source.getCurrentPositionAsync(), f.source.watchPositionAsync({}, () => {})]);
  assert.deepEqual(f.counts(), [1, 1, 1]);
  assert.equal(f.watches.length, 0);
  assert.equal(await f.source.supportsBackground(), true);
  assert.deepEqual(f.counts(), [2, 1, 1]);
  const older = androidPositionSource(null, f.expo);
  assert.ok(await older.supportsBackground());
  await older.getCurrentPositionAsync();
  f.fail();
  await assert.rejects(older.getCurrentPositionAsync(), /GPS unavailable/);
  await assert.rejects(
    older.watchPositionAsync({}, () => {}),
    /GPS unavailable/,
  );
});

test('foreground system watches keep fix identity and provenance, and only release their own listener', async () => {
  const f = lab();
  const a: LocationObject[] = [],
    b: LocationObject[] = [],
    errors: string[] = [];
  const first = await f.source.watchPositionAsync({timeInterval: 1800, distanceInterval: 2}, (p) =>
    a.push(p),
  );
  const second = await f.source.watchPositionAsync(
    {},
    (p) => b.push(p),
    (e) => errors.push(e),
  );
  assert.deepEqual(f.watches, [
    [1, 1800, 2],
    [2, 1000, 0],
  ]);
  f.emit(2);
  f.emit(1, fix());
  assert.deepEqual(errors, ['GPS unavailable']);
  assert.equal(b.length, 0);
  assert.equal(a[0].mocked, true);
  assert.deepEqual(a[0].coords, {
    latitude: 45,
    longitude: 9,
    accuracy: 6,
    speed: null,
    heading: null,
    altitude: null,
    altitudeAccuracy: null,
  });
  const p = fix();
  Object.assign(p.coords, {speed: 0, heading: 359, altitude: 47, altitudeAccuracy: 12});
  f.emit(2, p);
  assert.deepEqual(b[0], p);
  first.remove();
  first.remove();
  f.emit(1, p);
  assert.equal(a.length, 1);
  assert.equal(f.listeners.size, 1);
  second.remove();
  assert.equal(f.listeners.size, 0);
  assert.deepEqual(f.stopped, [1, 2]);
  assert.equal(await f.source.supportsBackground(), false);
});

test('a planner or parking request ignores stale data, then releases the sensor after the first valid answer', async () => {
  const f = lab();
  const request = f.source.getCurrentPositionAsync();
  await settle();
  f.emit(1, fix(20000));
  f.emit(1, fix(-5000));
  const fresh = fix();
  f.emit(1, fresh);
  assert.equal((await request).timestamp, fresh.timestamp);
  assert.equal(f.listeners.size, 0);
  assert.deepEqual(f.stopped, [1]);
  assert.deepEqual(f.counts(), [1, 0, 0]);
});

test('provider rejection, disabled GPS, a lost bridge and timeout release every subscription', async () => {
  const denied = lab(false, false);
  await assert.rejects(
    denied.source.watchPositionAsync({}, () => {}),
    /GPS unavailable/,
  );
  await assert.rejects(denied.source.getCurrentPositionAsync(), /GPS unavailable/);
  assert.equal(denied.listeners.size, 0);
  assert.deepEqual(denied.stopped, [1, 2]);
  const f = lab();
  f.receiver.hasPlayServices = async () => {
    throw new Error('not installed');
  };
  f.receiver.remove = async () => {
    throw new Error('bridge closed');
  };
  const request = f.source.getCurrentPositionAsync();
  await settle();
  f.emit(1);
  await assert.rejects(request, /GPS unavailable/);
  await assert.rejects(f.source.getCurrentPositionAsync({}, 6), /GPS took too long/);
  assert.equal(f.listeners.size, 0);
});

test('an installed but failing fused provider falls back on the same watch and position interfaces', async () => {
  const f = lab(true);
  f.fail();
  const watch = await f.source.watchPositionAsync({}, () => {});
  const current = f.source.getCurrentPositionAsync();
  await settle();
  f.emit(2, fix());
  assert.equal((await current).mocked, true);
  watch.remove();
  assert.deepEqual(f.stopped, [2, 1]);
  assert.equal(f.listeners.size, 0);
});

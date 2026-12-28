// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {batteryCaptureIsOld, createBatteryInspection} from '../src/bluetooth/plugins/pro2Battery';
import {matchesReadReply, PacketStream, validPlain} from '../src/bluetooth/plugins/m365Packets';

const words = (...values: number[]) => Uint8Array.from(values.flatMap((v) => [v & 255, v >> 8]));
const cells = Array.from({length: 10}, (_, i) => 3850 + i);
const sample = new Map([
  [0x17, words(0x0126, 12500, 12000)],
  [0x31, words(7150, 60, 0, 3854, 0x3030)],
  [0x40, words(...cells)],
  [0x1b, words(36, 44)],
]);
function fixture() {
  let now = 123456,
    active = true,
    linked = true,
    blockTime = 10;
  const calls: number[][] = [],
    progress: number[] = [],
    values = new Map(sample);
  const inspect = createBatteryInspection(
    async (target, reg, length, allowed) => {
      assert.ok(allowed());
      calls.push([target, reg, length]);
      now += blockTime;
      const value = values.get(reg);
      if (!value) throw new Error('dropped');
      return value;
    },
    () => linked,
    () => now
  );
  const run = (previous?: import('../src/bluetooth/plugins/pro2Battery').BatteryDetails) =>
    inspect({active: () => active, progress: (f) => progress.push(f), previous});
  return {
    calls,
    values,
    progress,
    run,
    stop: () => (active = false),
    disconnect: () => (linked = false),
    delay: (n: number) => (blockTime = n),
  };
}
test('inspection uses four fixed BMS reads and preserves the times and units received', async () => {
  const {run, progress, calls, values} = fixture();
  const a = await run();
  assert.equal(a.status, 'complete');
  if (a.status !== 'complete') return;
  assert.deepEqual(calls, [
    [34, 23, 6],
    [34, 49, 10],
    [34, 64, 20],
    [34, 27, 4],
  ]);
  assert.deepEqual(progress, [0.25, 0.5, 0.75, 1]);
  assert.deepEqual(a.snapshot.spec, {
    at: 123466,
    value: {firmware: '0x0126', designMAh: 12500, fullMAh: 12000},
  });
  assert.equal(a.snapshot.remaining?.value, 7150);
  assert.equal(a.snapshot.cells?.value.calculated.spreadMV, 9);
  assert.equal(a.snapshot.cells?.value.calculated.averageMV, 3854.5);
  assert.deepEqual(a.snapshot.usage, {at: 123496, value: {cycles: 36, chargingSessions: 44}});
  values.set(0x31, words(0, 0, 0, 3100, 0));
  values.set(0x1b, words(0, 0));
  values.delete(0x40);
  const b = await run(a.snapshot);
  assert.equal(b.status, 'partial');
  if (b.status !== 'partial') return;
  assert.equal(b.snapshot.remaining?.value, 0);
  assert.equal(b.snapshot.usage?.value.cycles, 0);
  assert.equal(b.snapshot.cells, a.snapshot.cells);
  assert.ok(b.snapshot.spec.at > b.snapshot.cells!.at);
  assert.equal(a.snapshot.remaining?.value, 7150);
  values.set(0x17, words(0x0126, 12200, 11500));
  const c = await run(b.snapshot);
  assert.equal(c.status, 'partial');
  if (c.status === 'partial') assert.equal(c.snapshot.cells, undefined);
  values.delete(0x17);
  assert.deepEqual(await run(a.snapshot), {status: 'unavailable', snapshot: a.snapshot});
});
test('unknown or inconsistent specifications stop before reading other groups', async () => {
  const {run, calls, values} = fixture();
  for (const spec of [
    words(0x0125, 12200, 11111),
    words(0x0126, 65535, 65535),
    words(0x0126, 12500, 0),
    words(0x0126),
  ]) {
    values.set(0x17, spec);
    assert.equal((await run()).status, spec[0] === 0x25 ? 'unsupported' : 'unavailable');
  }
  assert.ok(calls.every(([, reg]) => reg === 0x17));
});
test('invalid, inconsistent, truncated or absent replies never synthesize an observation', async () => {
  const {values, run} = fixture();
  for (const [remaining, voltage, percent, cell, cycle] of [
    [12100, 3900, 94, 5510, 65535],
    [100, 0, 1, 1, 65535],
    [800, 3800, 103, 0, 65535],
    [400, 6000, 3, 65535, 65535],
    [65535, 3800, 3, 900, 65535],
  ]) {
    values.set(0x31, words(remaining, percent, 0, voltage, 0));
    values.set(0x40, words(cell, ...cells.slice(1)));
    values.set(0x1b, words(cycle, 42));
    const a = await run();
    assert.equal(a.status, 'partial');
    if (a.status === 'partial') assert.deepEqual(Object.keys(a.snapshot), ['spec']);
  }
  values.set(0x1b, words(12, 65535));
  const invalidSession = await run();
  assert.ok(invalidSession.status === 'partial' && !invalidSession.snapshot.usage);
  values.clear();
  assert.equal((await run()).status, 'unavailable');
});
test('a full battery can slightly exceed nominal capacity, without clamping implausible replies', async () => {
  for (const [remaining, percent, ok] of [
    [12005, 100, 1],
    [12120, 100, 1],
    [12121, 100, 0],
    [12005, 96, 0],
  ]) {
    const f = fixture();
    f.values.set(0x31, words(remaining, percent, 0, 4200, 0x3030));
    const a = await f.run();
    assert.ok(a.status === 'complete' || a.status === 'partial');
    assert.equal(a.snapshot.remaining?.value, ok ? remaining : undefined);
  }
});
test('no simultaneous requests, late progress or cross-session reads', async () => {
  for (const key of ['stop', 'disconnect'] as const) {
    const f = fixture();
    const active = f.run(),
      second = f.run();
    f[key]();
    assert.equal((await active).status, 'cancelled');
    assert.equal((await second).status, 'cancelled');
    assert.equal((await f.run()).status, 'cancelled');
    assert.equal(f.calls.length, 1);
    assert.deepEqual(f.progress, []);
  }
  const f = fixture();
  for (const ms of [6001, -1, NaN]) {
    f.delay(ms);
    assert.equal((await f.run()).status, 'unavailable');
  }
});
test('a disconnect, a clock anomaly, or one minute of age marks a cached reading', () => {
  assert.equal(batteryCaptureIsOld(500, true, 60499), false);
  for (const t of [NaN, Infinity, 70000, 500]) assert.equal(batteryCaptureIsOld(t, true, 60500), true);
  assert.equal(batteryCaptureIsOld(500, false, 501), true);
});
test('reply matching checks sender, command, register, target, transport and exact payload length', () => {
  const payload = sample.get(0x1b)!;
  for (const [legacy, header] of [
    [false, [0x25, 1, 0x1b]],
    [true, [0x22, 0x3e, 1, 0x1b]],
  ] as const) {
    const match = (b: Uint8Array) => matchesReadReply(b, 0x22, 0x1b, 4, legacy);
    const good = Uint8Array.of(...header, ...payload);
    assert.ok(match(good));
    for (let i = 0; i < header.length; i++) {
      const bad = good.slice();
      bad[i]++;
      assert.equal(match(bad), false);
    }
    assert.equal(match(good.slice(1)), false);
    assert.equal(match(good.slice(0, -1)), false);
    assert.equal(matchesReadReply(good, 0x25, 0x1b, 4, legacy), false);
    assert.equal(matchesReadReply(good, 0x20, 0x1b, 4, legacy), false);
  }
  const body = [6, 0x25, 1, 0x1b, ...payload],
    check = ~body.reduce((a, b) => a + b, 0) & 65535;
  const frame = Uint8Array.of(0x55, 0xaa, ...body, ...words(check));
  const stream = new PacketStream();
  assert.deepEqual(stream.feed(frame.slice(0, 5)), []);
  const [response] = stream.feed(frame.slice(5));
  assert.equal(validPlain(response), true);
  assert.ok(matchesReadReply(response.slice(3, -2), 0x22, 0x1b, 4, false));
  response[4]++;
  assert.equal(validPlain(response), false);
});

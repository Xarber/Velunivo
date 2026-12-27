import test from 'node:test';
import assert from 'node:assert/strict';
import {consumeEstimatedCharge, batteryCurve} from '../src/core/rideBatteryEstimate';
import {RecordedRide, RideSample} from '../src/core/recordings';
import {manualBatteryReading, recentBatteryCharge} from '../src/core/lastBattery';

import {createBatteryTraining, rememberedCharge} from '../src/core/batteryTraining';

test('charge follows learned discharge bands continuously across thresholds', () => {
  const curve = {count: 10, rate: 0.001, bins: {'80': 0.002, '70': 0.001}};
  assert.equal(consumeEstimatedCharge(85, 1000, curve), 83);
  assert.equal(consumeEstimatedCharge(85, 3000, curve), 79.5);
  assert.equal(consumeEstimatedCharge(85, 200000, curve), 0);
  assert.equal(consumeEstimatedCharge(85, NaN, curve), null);
  assert.equal(consumeEstimatedCharge(85, -1, curve), null);
  assert.equal(consumeEstimatedCharge(85, 1000, {...curve, rate: 0, bins: {}}), null);
});
test('no historical evidence never invents a disconnected battery curve', () => {
  assert.equal(batteryCurve([], {id: 'v'}), null);
  assert.equal(batteryCurve([], {id: 'sharing-scooter'}), null);
});
function history() {
  return Array.from({length: 10}, (_, k) => {
    const at = 1000000 + k * 2000000,
      ride: RecordedRide = {
        id: 'r' + k,
        name: 'Test',
        vehicle: {id: 'v', kind: 'escooter', name: 'Scooter', maxSpeed: 25, ridingLimit: 25},
        startedAt: at,
        endedAt: at + 1000000,
        status: 'finished',
        meters: 2000,
        samples: 201,
        chunks: 1,
        preview: [],
        startLabel: 'A',
        endLabel: 'B',
        batteryFeedback: 'answered',
        batteryUsageSource: 'bluetooth',
        batteryUsagePercent: 10,
        bluetooth: {
          schema: 1,
          pluginId: 'm365',
          startAt: at,
          endAt: at + 1000000,
          startBattery: 90,
          endBattery: 80,
          chargedOrInconsistent: false,
          interrupted: false,
          interruptions: 0,
        },
      };
    const samples: RideSample[] = Array.from({length: 201}, (_, i) => ({
      fix: {
        coordinate: [9 + (i * 10) / (111195 * Math.cos(Math.PI / 4)), 45],
        timestamp: at + i * 5000,
        accuracy: 5,
        speed: 2,
      },
      compass: null,
      accelerometer: null,
      gyroscope: null,
      bluetooth: {
        vehicleId: 'v',
        pluginId: 'm365',
        simulated: false,
        state: 'connected',
        timestamp: at + i * 5000,
        fields: {batteryPercent: {value: 90 - i / 20, unit: '%', timestamp: at + i * 5000, source: 'vehicle'}},
      },
    }));
    return {ride, samples};
  });
}
test('ten real stable discharges train a real charge band; nine rides and simulated summaries cannot qualify', () => {
  const data = history(),
    curve = batteryCurve(data, {id: 'v'});
  assert(curve);
  assert.equal(curve.count, 10);
  assert(Math.abs(curve.bins['80'] - 0.005) < 0.0001);
  assert.equal(batteryCurve(data.slice(0, 9), {id: 'v'}), null);
  for (const r of data) r.ride.bluetooth!.simulated = true;
  assert.equal(batteryCurve(data, {id: 'v'}), null);
});
test('manual feedback subtracts once and never refreshes the original real charge age', () => {
  const old = {percent: 80, timestamp: 1000},
    ride = {id: 'r', startedAt: 2000, endedAt: 5000},
    next = manualBatteryReading(old, ride, 15)!;
  assert.equal(next.percent, 65);
  assert.equal(next.measuredAt, 1000);
  assert.equal(next.measuredPercent, 80);
  assert.equal(manualBatteryReading(next, ride, 15), undefined);
  assert.equal(manualBatteryReading(old, ride, NaN), undefined);
  assert.equal(recentBatteryCharge(next, true, 90, 1000 + 4 * 86400000).source, 'assumed');
});

test('unsuitable histories need no samples and only recent actual charge is eligible', async () => {
  const data = history().map((x) => x.ride);
  const c = new AbortController();
  const train = createBatteryTraining(async () => {
    throw new Error('unnecessary sample read');
  });
  assert.equal(await train('v', data.slice(1), 0, c.signal), null);
  assert.equal(await train('sharing-scooter', data, 0, c.signal), null);
  assert.equal(
    await train(
      'v',
      data.map((r) => ({...r, meters: 110})),
      0,
      c.signal
    ),
    null
  );
  const now = 1000000000;
  assert.equal(rememberedCharge(undefined, now), null);
  assert.equal(rememberedCharge({timestamp: now + 1550, percent: 10}, now), null);
  assert.equal(rememberedCharge({timestamp: now, measuredAt: now - 259200001, percent: 90}, now), null);
  assert.equal(rememberedCharge({timestamp: now, measuredAt: NaN, percent: 90}, now), null);
  assert.equal(rememberedCharge({timestamp: now - 86400000, percent: 36}, now), 31);
});
test('battery readers share a curve and a failed or abandoned job can retry', async () => {
  const data = history(),
    summaries = data.map(({ride}) => ride);
  let reads = 0,
    fail = true;
  const train = createBatteryTraining(async (r) => {
    if (fail) throw new Error('storage error');
    reads++;
    return data.find((row) => row.ride.id === r.id)!.samples;
  });
  const a = new AbortController(),
    b = new AbortController();
  await assert.rejects(train('v', summaries, 0, a.signal), /storage error/);
  fail = false;
  const p = train('v', summaries, 0, a.signal),
    q = train('v', summaries.slice(), 0, b.signal);
  a.abort();
  assert.equal(await p, null);
  assert.deepEqual(await q, batteryCurve(data, {id: 'v'}));
  assert.equal(reads, 10);
  assert.equal((await train('v', summaries, 0, b.signal))?.count, 10);
  assert.equal(reads, 10);
  const pending = train('v', summaries, 1, b.signal);
  b.abort();
  assert.equal(await pending, null);
  assert.equal(await train('v', summaries, 0, b.signal), null);
  assert.equal((await train('v', summaries, 1, new AbortController().signal))?.count, 10);
  assert.equal(reads, 20);
});

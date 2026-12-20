// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {cellSummary, decodeBattery, survey} from '../src/bluetooth/plugins/pro2Diagnostics';
const bytes = (...words: number[]) => Uint8Array.from(words.flatMap(v => [v & 255, v >> 8]));

test('ten groups preserve ties and calculate unrounded deviations', () => {
  const values = [4000, 4000, 4010, 4010, 4010, 4010, 4010, 4010, 4020, 4020];
  const cells = cellSummary(bytes(...values))!;
  assert.deepEqual(cells.calculated, {averageMV: 4010, spreadMV: 20, meanAbsoluteDeviationMV: 4, worstDeviationMV: 10});
  assert.equal(cells.groups.filter(g => g.highest).length, 2);
  assert.equal(cells.groups[0].deltaMV, -10);
  assert.equal(cellSummary(bytes(4000)), null);
  assert.equal(cellSummary(new Uint8Array(20)), null);
});

test('battery current is signed, charging is independent, unavailable data remains unknown', () => {
  assert.deepEqual(decodeBattery('pack', bytes(12000,101,-123,4050,0xff2a)), {
    remainingEstimateMAh:12000, percent:null, currentA:-1.23, voltageV:40.5, temperaturesC:[22,null],
  });
  assert.deepEqual(decodeBattery('status', bytes(64)), {charging:true});
  assert.deepEqual(decodeBattery('usage', bytes(12,40)), {cycles:12, chargingSessions:40});
  assert.deepEqual(decodeBattery('specification', bytes(1,12000,11900)), {firmwareWord:1, designMAh:12000, fullMAh:11900});
  assert.equal(decodeBattery('cells', new Uint8Array(20)), null);
  assert.equal(decodeBattery('usage', bytes(1)), null);
  assert.equal(decodeBattery('status', bytes(65535)), null);
});

test('configuration interpretation requires complete, consistent windows and bounded values', () => {
  const w = Array(256).fill(0);
  w[0] = 0xfaaf; w[178] = 2; w[81] = 4; w[247] = 30;
  const block = () => ({register:0, bytes:Array.from(bytes(...w))});
  const result = survey({base:block()})!;
  assert.deepEqual(result.profiles.map(p => p.alwaysOnHeadlight), [false,true,false]);
  assert.equal(result.lockedMinutes,0);
  assert.equal(result.globalWords.length,78);
  assert.equal(survey({}),null);
  assert.equal(survey({base:block(),bad:{register:178,bytes:[3,0]}}),null);
  assert.equal(survey({bad:{register:-1,bytes:[]}}),null);
  assert.equal(survey({bad:{register:0,bytes:[256,0]}}),null);
  w[248] = 9;
  assert.equal(survey({base:block()}), null);
});

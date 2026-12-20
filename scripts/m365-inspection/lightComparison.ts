// SPDX-License-Identifier: AGPL-3.0-only
import type {Observation} from './controlLab';
type LightSample = Observation & {capturedAt:string; speedMetresPerSecond:number; controllerStatus:{rawWord:number}|null};
import {survey} from '../../src/bluetooth/plugins/pro2Diagnostics';

// Compare an owner-observed A/B/A cycle. A returning bit is a correlation
// only. A single simultaneous change cannot separate front and rear lamps.
export function compareLights(a: LightSample, b: LightSample, restored: LightSample) {
  const snapshots = [a,b,restored];
  const times = snapshots.map(s=>Date.parse(s.capturedAt));
  if (!(times[0] < times[1] && times[1] < times[2])) throw new Error('Need three distinct ordered observations');
  const configs = snapshots.map(s=>{
    const config = survey(s.blocks);
    if (!config || s.speedMetresPerSecond !== 0 || !s.ridingMode || !s.controllerStatus || !s.lightPreference)
      throw new Error('Need complete stationary readings');
    return JSON.stringify([config,s.ridingMode.rawWord]);
  });
  const changes = (key:'controllerStatus'|'lightPreference') => {
    const [start,middle,end] = snapshots.map(s=>s[key]!.rawWord);
    if (![start,middle,end].every(w=>Number.isInteger(w) && w >= 0 && w <= 65535)) throw new Error('Invalid controller word');
    return {start,middle,end,returningMask:(start ^ middle) & (middle ^ end),residualMask:start ^ end};
  };
  return {configurationAndModeStable:configs[0]===configs[1] && configs[0]===configs[2],
    configurationAndModeRestored:configs[0]===configs[2],
    status:changes('controllerStatus'),preference:changes('lightPreference')};
}

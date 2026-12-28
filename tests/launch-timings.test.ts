// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {launchTimings} from '../src/core/launchTimings';

test('launch diagnostics preserve only the first elapsed duration per milestone',()=>{
  let t=1200;
  const reports:unknown[]=[];
  const clock=launchTimings(()=>t,(step,ms)=>reports.push([step,ms]));
  t+=2.9;
  clock.mark('storeReady');
  t+=200;
  clock.mark('storeReady');
  t+=15;
  clock.mark('previewRequested');
  assert.deepEqual(reports,[['storeReady',3],['previewRequested',218]]);
  const snapshot=clock.snapshot();
  snapshot.storeReady=0;
  assert.deepEqual(clock.snapshot(),{storeReady:3,previewRequested:218});
});
test('failed timing samples never block later measurements',()=>{
  let t=1200;
  const clock=launchTimings(()=>t,()=>{});
  t=NaN;
  clock.mark('mapReady');
  assert.deepEqual(clock.snapshot(),{});
  t=1140;
  clock.mark('mapReady');
  assert.deepEqual(clock.snapshot(),{mapReady:0});
});

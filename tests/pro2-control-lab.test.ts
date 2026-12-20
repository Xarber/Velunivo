// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {simulateTrial, type Trial} from '../scripts/m365-inspection/controlLab';
function sample() {
  const words = Array(256).fill(0);
  words[0]=0xfaaf; words[178]=3; words[81]=0x1230;
  words.splice(238,3,3,12,4);
  return {blocks:{all:{register:0,bytes:words.flatMap(w=>[w&255,w>>>8])}},
    ridingMode:{rawWord:2},lightPreference:{rawWord:16}};
}
test('only the selected word or flag may change, and restoration requires the original state',()=>{
  const trials:[Trial,number,number][] = [
    [{kind:'activeProfile',value:1},178,1],
    [{kind:'normalMinutes',value:10},247,10],
    [{kind:'lockedMinutes',value:300},248,300],
    [{kind:'alwaysOnHeadlight',profile:2,value:true},81,0x1234],
  ];
  for (const [action,i,w] of trials) {
    const source=sample(), expected=sample(), t=simulateTrial(source,action);
    expected.blocks.all.bytes.splice(i*2,2,w&255,w>>>8);
    assert.ok(t.matches(expected));
    assert.ok(!t.restored(expected));
    expected.blocks.all.bytes[70]++;
    assert.ok(!t.matches(expected));
    assert.ok(t.restored(source));
    assert.deepEqual(source,sample());
  }
});
test('mode and tail checks never conflate a preference with the physical lamp',()=>{
  const source=sample();
  const mode=simulateTrial(source,{kind:'ridingMode',value:0});
  assert.ok(mode.matches({...source,ridingMode:{rawWord:0}}));
  const tail=simulateTrial(source,{kind:'tailAlwaysOn',value:true});
  assert.ok(tail.matches({...source,lightPreference:{rawWord:18}}));
  assert.ok(!tail.matches({...source,lightPreference:{rawWord:2}}));
  assert.throws(()=>simulateTrial({...source,lightPreference:null},{kind:'tailAlwaysOn',value:true}));
  assert.throws(()=>simulateTrial(source,{kind:'lockedMinutes',value:2}));
  assert.throws(()=>simulateTrial(source,{kind:'normalMinutes',value:31}));
  assert.throws(()=>simulateTrial({...source,blocks:{}},{kind:'ridingMode',value:0}));
});

import {compareLights} from '../scripts/m365-inspection/lightComparison';
test('light comparisons separate reversible bits from drift and reject incomplete or repeated observations',()=>{
  const record=(time:number,status:number)=>({...sample(),speedMetresPerSecond:0,
    capturedAt:new Date(time).toISOString(),controllerStatus:{rawWord:status}});
  const a=record(1,0),b=record(2,7),c=record(3,4);
  const result=compareLights(a,b,c);
  assert.equal(result.status.returningMask,3);
  assert.equal(result.status.residualMask,4);
  assert.equal(result.preference.returningMask,0);
  assert.ok(result.configurationAndModeStable);
  assert.throws(()=>compareLights(a,a,c));
  assert.throws(()=>compareLights(a,{...b,lightPreference:null},c));
  assert.throws(()=>compareLights(a,record(2,-1),c));
  assert.throws(()=>compareLights(a,{...b,speedMetresPerSecond:1},c));
  b.blocks.all.bytes[50]++;
  const change=compareLights(a,b,c);
  assert.ok(!change.configurationAndModeStable && change.configurationAndModeRestored);
});

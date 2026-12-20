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

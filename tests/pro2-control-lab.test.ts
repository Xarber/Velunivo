// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {simulateTrial, type Trial} from '../scripts/m365-inspection/controlLab';

import {compareLights} from '../scripts/m365-inspection/lightComparison';

import {lightingTrial} from '../scripts/m365-inspection/scheduledLights';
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

test('local schedule simulation runs once per confirmed ride, including a reconnect across midnight',()=>{
 const observation=sample();
 const older=sample();older.blocks.all.bytes[480]=2;
 const base={rideId:'A',confirmed:true,connected:true,now:15000,observedAt:14900,minuteOfDay:1260,observation};
 const run=lightingTrial(1260,360);
 for(const variant of [{confirmed:false},{connected:false},{minuteOfDay:360},{minuteOfDay:1259},{minuteOfDay:1440},
   {now:NaN},{now:14900-1},{observedAt:9000},{rideId:''},{observation:older},
   {observation:{...observation,blocks:{}}},{observation:{...observation,ridingMode:null}},
   {observation:{...observation,lightPreference:null}}])assert.equal(run({...base,...variant}),undefined);
 const planned=run(base);
 assert.equal(planned?.provenance,'simulation');assert.equal(planned?.holdMs,1500);
 assert.equal(planned?.profile,3);
 const withLight=structuredClone(observation);
 withLight.blocks.all.bytes[140*2]|=4;
 assert.equal(planned?.enabled(withLight),true);
 assert.equal(planned?.restored(withLight),false);
 assert.equal(planned?.restored(observation),true);
 withLight.blocks.all.bytes[12]++;
 assert.equal(planned?.enabled(withLight),false);
 assert.equal(run({...base,connected:false}),undefined);
 assert.equal(run({...base,minuteOfDay:0}),undefined);
 assert.ok(run({...base,rideId:'B',minuteOfDay:359}));
 assert.equal(run({...base,rideId:'C',observation:withLight}),undefined);
 assert.equal(run({...base,rideId:'C'}),undefined);
 assert.equal(run({...base,rideId:'D',lightsAlreadyRequested:true}),undefined);
 assert.equal(run({...base,rideId:'D'}),undefined);
 const afternoon=lightingTrial(720,960);
 assert.equal(afternoon({...base,minuteOfDay:960}),undefined);
 assert.ok(afternoon({...base,minuteOfDay:720}));
 for(const m of [-1,0,1440,0.5,NaN])assert.throws(()=>lightingTrial(m,0));
});

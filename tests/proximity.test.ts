// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {canAct,isTrustedStop,ProximityDetector,readProximity,signalReading} from '../src/bluetooth/plugins/proximityPolicy';
import {lockSpeedAllowed,safeStationary,withinLockSpeed} from '../src/bluetooth/plugins/m365ControlPolicy';
import {readPreferences,belowWheelLimit} from '../src/bluetooth/plugins/shfwPreferences';
import type {BridgeSnapshot} from '../src/bluetooth/types';
import {clearVehiclePosition,observeVehiclePosition,recentVehiclePosition} from '../src/services/vehiclePosition';
import type {LocationObject} from 'expo-location';
import {ridingPromptProps} from '../src/core/ridingPrompt';

const t=50000;
function snapshot(at:number,signal=-92,locked=false,speed=0):BridgeSnapshot{
  return {state:'connected',message:'',vehicleId:'one',connectedAt:t,pluginId:'xiaomi-m365-v1',
    capabilities:{fields:['speed','signal'],commands:['lock','unlock'],authentication:'test',limitations:[]},
    fields:{signal:{value:signal,timestamp:at,unit:'dBm',source:'vehicle'},speed:{value:speed,timestamp:at,unit:'m/s',source:'vehicle'}},
    extensions:{locked:{value:locked,unit:'boolean',timestamp:at,source:'vehicle'}}};
}

test('lock boundary is inclusive in controls, proximity and the native prompt. Configuration has independent guards',()=>{
  for(const [kmh,ok] of [[-1,false],[0,true],[1.999,true],[2,true],[2.001,false],[10,false],[NaN,false],[Infinity,false]] as const){
    const speed=kmh/3.6,s=snapshot(t,-90,false,speed);
    assert.equal(withinLockSpeed(speed),ok);
    assert.equal(lockSpeedAllowed(s,t),ok);
    assert.equal(canAct(s,'one','lock',t),ok);
    assert.equal(canAct(snapshot(t,-41,true,speed),'one','unlock',t),ok);
    assert.equal(!!ridingPromptProps(s,'one',t).promptLockEnabled,ok);
    if(kmh===2)assert.equal(safeStationary(s,t),false);
  }
  assert(!lockSpeedAllowed(snapshot(t),t+3001));
  assert(!lockSpeedAllowed(snapshot(t),t-1));
  assert(!lockSpeedAllowed({...snapshot(t),connectedAt:t+1},t+5));
  for (const change of [{source:'gps' as const},{unit:'%' as const},{value:true}]){
    const s=snapshot(t);s.fields.speed={...s.fields.speed!,...change};
    assert(!lockSpeedAllowed(s,t));
  }
  for(const v of [0,2,10,-1,1.1,'9',null,100]){
    const limit=readPreferences(JSON.stringify({wheelLimitKmh:v})).wheelLimitKmh;
    assert.equal(limit,v===0||v===10?v:2);
  }
  assert(belowWheelLimit(0,0));assert(!belowWheelLimit(.01,0));
  assert(belowWheelLimit(.5,2));assert(!belowWheelLimit(2/3.6,2));
});

test('RSSI only uses real observations in the current connection and matching target',()=>{
  const s=snapshot(t);
  assert.deepEqual(signalReading(s,'one',t),{value:-92,timestamp:t});
  assert.equal(signalReading(s,'other',t),undefined);
  assert.equal(signalReading(s,'one',t+15001),undefined);
  assert.equal(signalReading(s,'one',t-2),undefined);
  for(const change of [{simulated:true},{state:'disconnected' as const},{connectedAt:t+1},{fields:{}}])
    assert.equal(signalReading({...s,...change},'one',t),undefined);
  for(const value of [0,20,-127,NaN])assert.equal(signalReading(snapshot(t,value),'one',t),undefined);
  const old=snapshot(t);old.extensions.locked.timestamp=t-1;
  assert(!canAct(old,'one','lock',t));
});
test('proximity needs a transition, multiple fresh speeds, dwell and hysteresis. It never uses loss as evidence',()=>{
  const d=new ProximityDetector();
  let time=t;
  function step(db:number,locked=false,speed=0){
    time+=1300;return d.observe(snapshot(time,db,locked,speed),'one',time);
  }
  for(const db of [-92,-93,-94,-54,-88,-72,-93,-93])assert.equal(step(db),undefined);
  assert.equal(step(-92),'lock');
  for(const db of [-91,-93,-93,-74,-65,-43,-42])assert.equal(step(db,true),undefined);
  assert.equal(step(-38,true),'unlock');
  for(const db of [-42,-40,-40,-40])assert.equal(step(db,true),undefined);
  d.reset();
  for(const db of [-55,-89,-89])assert.equal(step(db),undefined);
  assert.equal(step(-92,false,4),undefined);
  assert.equal(d.observe({...snapshot(time),state:'disconnected'},'one',time),undefined);
  for(const db of [-89,-91,-92])assert.equal(step(db),undefined);
  assert.equal(step(-54),undefined);
  const dup=snapshot(time+1200);
  for(let i=0;i<5;i++)assert.equal(d.observe(dup,'one',time+1200+i*400),undefined);
  time+=7000;
  for(const db of [-90,-91,-92])assert.equal(step(db),undefined);
});
test('manual lock or unlock in the same zone is not undone',()=>{
  const d=new ProximityDetector();
  for (const [i,db] of [-71,-42,-40,-35,-35,-33].entries()){
    const n=t+1300*i;
    assert.equal(d.observe(snapshot(n,db,i>1),'one',n),undefined);
  }
});
test('trusted locations require opted-in scope, existing place, fresh and accurate fix wholly in range',()=>{
  const rule={placeId:'home',radius:50,proximity:false};
  const prefs=readProximity(JSON.stringify({lockFar:true,trusted:[rule,rule,{placeId:'work',radius:-1}]}));
  assert.deepEqual(prefs,{lockFar:true,unlockNear:false,trusted:[rule]});
  const fix={coordinate:[12,42] as [number,number],accuracy:4,timestamp:t};
  const places=[{id:'home',name:'Example',address:'',coordinate:fix.coordinate}];
  assert(isTrustedStop(prefs,places,fix,false,t));
  assert(!isTrustedStop(prefs,places,fix,true,t));
  prefs.trusted[0].proximity=true;
  assert(isTrustedStop(prefs,places,fix,true,t));
  assert(!isTrustedStop(prefs,[],fix,true,t));
  for (const value of [undefined,{...fix,timestamp:t-30001},{...fix,timestamp:t+1},
    {...fix,accuracy:51},{...fix,coordinate:[12,42.00044] as [number,number]}])
    assert(!isTrustedStop(prefs,places,value,true,t));
  for(const value of [null,'{','{"lockFar":true}','{"unlockNear":"yes","trusted":[]}'])
    assert.deepEqual(readProximity(value),{lockFar:false,unlockNear:false,trusted:[]});
});

test('position cache accepts only recent genuine fixes and expires without starting a watcher',()=>{
  clearVehiclePosition();
  const point={timestamp:t,coords:{longitude:12,latitude:42,accuracy:5}} as LocationObject;
  for(const change of [{mocked:true},{timestamp:t-30001},{timestamp:t+1},{coords:{...point.coords,latitude:91}}])
    observeVehiclePosition({...point,...change},t);
  assert.equal(recentVehiclePosition(t-2000,t),undefined);
  observeVehiclePosition(point,t);observeVehiclePosition({...point,timestamp:t-1},t);
  assert.deepEqual(recentVehiclePosition(t,t),{coordinate:[12,42],accuracy:5,timestamp:t});
  assert(!recentVehiclePosition(t+1,t+2));assert(!recentVehiclePosition(t,t+30001));
  clearVehiclePosition();assert(!recentVehiclePosition(t,t));
});

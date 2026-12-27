// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {batteryDisplay,batterySymbol} from '../src/bluetooth/batteryDisplay';
import type {BridgeSnapshot} from '../src/bluetooth/types';

const now=12345678;
function snapshot(value:number,simulated=false):BridgeSnapshot{
  const source=simulated?'simulator':'vehicle';
  return {vehicleId:'bike',message:'',state:'connected',simulated,extensions:{},fields:{
    batteryPercent:{source,timestamp:now,unit:'%',value},
    charging:{source,timestamp:now,unit:'boolean',value:true},
  }};
}

test('garage snapshots stay stable across unrelated telemetry and repeated battery packets',()=>{
  const read=batteryDisplay('bike',true);
  const first=read(snapshot(58),now);
  assert.deepEqual(first,{percent:58,charging:true,simulated:false});
  for(let i=1;i<=2000;i++){
    const s=snapshot(58.1);
    s.fields.speed={source:'vehicle',unit:'m/s',value:i%10,timestamp:now+i};
    s.fields.batteryPercent!.timestamp=now+i;
    assert.equal(read(s,now+i),first);
  }
  assert.notEqual(read(snapshot(57),now),first);
  assert.equal(read(snapshot(57),now+30001),undefined);
  assert.equal(read(snapshot(57),now-2001),undefined);
  assert.equal(read(snapshot(57),now)?.percent,57);
});

test('battery display distinguishes stale charging, hidden state and simulations',()=>{
  const read=batteryDisplay('bike',true);
  const s=snapshot(0);
  assert.equal(read(s,now)?.percent,0);
  assert.equal(batteryDisplay('bike',false)(s,now)?.charging,false);
  s.fields.charging!.timestamp=now-30001;
  assert.equal(read(s,now)?.charging,false);
  assert.equal(read(snapshot(51,true),now)?.simulated,true);
  assert.equal(read({...snapshot(51,true),simulated:false},now),undefined);
  assert.equal(read({...snapshot(51),state:'idle'},now),undefined);
  assert.equal(read({...s,vehicleId:'scooter'},now),undefined);
  assert.equal(batteryDisplay('sharing-scooter',true)({...s,vehicleId:'sharing-scooter'},now),undefined);
  for(const n of [NaN,Infinity,-2,101])assert.equal(read(snapshot(n),now),undefined);
  assert.equal(batterySymbol(100,true),'battery-charging-outline');
  assert.equal(batterySymbol(100,false),'battery-full-outline');
  assert.equal(batterySymbol(45,false),'battery-half-outline');
  assert.equal(batterySymbol(0,false),'battery-dead-outline');
});

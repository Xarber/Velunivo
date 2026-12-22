// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultNavigationOptions as options,defaultProfile, type Fix} from '../src/core/types';
import {restorePreferences} from '../src/core/preferences';
import {rideSpeeds} from '../src/core/rideSpeed';
import {displaySpeed} from '../src/core/rideView';
import {defaultBluetoothPreferences as visible} from '../src/bluetooth/preferences';
import type {BridgeSnapshot} from '../src/bluetooth/types';

const now=21000;
const fix:Fix={coordinate:[0,0],accuracy:4,speed:5,speedSource:'gps',timestamp:now};
const speed={source:'vehicle' as const,value:6,timestamp:now,unit:'m/s' as const};
const snapshot:BridgeSnapshot={state:'connected',vehicleId:'one',fields:{speed},extensions:{},message:''};
const both={...options,showBothSpeeds:true,showOtherSpeed:true};
const gpsFirst={...both,preferredSpeed:'gps' as const};

test('dashboard stays first by default and each optional display is independent',()=>{
  const base=rideSpeeds(options,visible,'one',fix,snapshot,now);
  assert.equal(base.primary?.kmh,21.6);
  assert.equal(base.secondary,undefined);
  assert.equal(base.inTelemetry,undefined);
  const expanded=rideSpeeds({...both,showBothSpeeds:false},visible,'one',{...fix,speedSource:'estimated'},snapshot,now);
  assert.equal(expanded.inTelemetry?.estimated,true);
  assert.equal(expanded.inTelemetry?.kmh,18);
  assert.equal(expanded.secondary,undefined);
  const twin=rideSpeeds({...gpsFirst,showOtherSpeed:false},visible,'one',fix,snapshot,now);
  assert.equal(twin.primary?.source,'gps');
  assert.equal(twin.secondary?.source,'dashboard');
  assert.equal(twin.inTelemetry,undefined);
  assert.equal(displaySpeed(twin.primary!.kmh,'mi').toFixed(0),'11');
  assert.equal(displaySpeed(twin.secondary!.kmh,'mi').toFixed(0),'13');
  assert.equal(rideSpeeds(gpsFirst,visible,'one',fix,snapshot,now).inTelemetry?.kmh,21.6);
  assert.equal(fix.speed,5);
  assert.equal(speed.value,6);
});

test('stale or absent speeds never duplicate a fallback or treat missing data as zero',()=>{
  for(const s of [undefined,{...snapshot,state:'disconnected' as const},{...snapshot,vehicleId:'two'},
    {...snapshot,fields:{}},{...snapshot,fields:{speed:{...speed,timestamp:now-3001}}},
    {...snapshot,fields:{speed:{...speed,value:NaN}}},{...snapshot,fields:{speed:{...speed,unit:'%' as const}}}]){
    const value=rideSpeeds(both,visible,'one',{...fix,speed:0},s,now);
    assert.equal(value.primarySource,'dashboard');
    assert.equal(value.primary,undefined);
    assert.equal(value.secondarySource,'gps');
    assert.equal(value.secondary?.kmh,0);
    assert.equal(rideSpeeds(options,visible,'one',fix,s,now).primary?.source,'gps');
    assert.equal(rideSpeeds(both,visible,'one',null,s,now).primary,undefined);
  }
  for(const f of [null,{...fix,speed:-1},{...fix,speed:null},{...fix,accuracy:999},{...fix,timestamp:0}]){
    const dual=rideSpeeds(gpsFirst,visible,'one',f,snapshot,now);
    assert.equal(dual.primarySource,'gps');
    assert.equal(dual.primary,undefined);
    assert.equal(dual.secondarySource,'dashboard');
    assert.equal(dual.secondary?.kmh,21.6);
    const single=rideSpeeds({...gpsFirst,showBothSpeeds:false},visible,'one',f,snapshot,now);
    assert.equal(single.primarySource,'gps');
    assert.equal(single.primary,undefined);
    assert.equal(single.secondarySource,undefined);
    assert.equal(single.inTelemetry?.source,'dashboard');
  }
});

test('metric visibility, private-vehicle binding and demo origin are enforced',()=>{
  assert.equal(rideSpeeds(both,{...visible,visible:{speed:false}},'one',fix,snapshot,now).primary?.source,'gps');
  for(const display of [
    rideSpeeds(both,visible,'sharing-scooter',fix,{...snapshot,vehicleId:'sharing-scooter'},now),
    rideSpeeds(both,visible,'one',fix,snapshot,now,true),
    rideSpeeds(both,visible,'one',fix,undefined,now),
  ]){
    assert.equal(display.primarySource,'dashboard');
    assert.equal(display.primary,undefined);
    assert.equal(display.secondary?.source,'gps');
  }
  assert.equal(rideSpeeds(gpsFirst,visible,'one',null,undefined,now).secondarySource,'dashboard');
  assert.equal(rideSpeeds(both,{...visible,visible:{speed:false}},'one',fix,snapshot,now).secondarySource,undefined);
  const simulated=rideSpeeds(both,visible,'one',fix,{...snapshot,simulated:true,fields:{speed:{...speed,source:'simulator'}}},now,true);
  assert.ok(simulated.primary?.demo&&simulated.secondary?.demo);
});
test('restore recognizes valid choices and safely upgrades older settings',()=>{
  const old=restorePreferences('{"preferredSpeed":"other","showBothSpeeds":"true"}',defaultProfile);
  assert.equal(old.preferredSpeed,'dashboard');
  assert.equal(old.showBothSpeeds,false);
  assert.equal(old.showOtherSpeed,false);
  const restored=restorePreferences(JSON.stringify(gpsFirst),defaultProfile);
  assert.equal(restored.preferredSpeed,'gps');
  assert.equal(restored.showBothSpeeds,true);
  assert.equal(restored.showOtherSpeed,true);
});

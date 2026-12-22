// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {activityTestData,previewOptions} from '../src/core/activityTestData';
import {androidLiveContent} from '../src/core/androidLiveUpdate';

test('a spectator preview never inherits group or private controls',()=>{
  const flags=previewOptions('shared');
  assert(flags.eta&&!flags.ride&&!flags.battery&&!flags.lock&&!flags.turn);
  const props=activityTestData('shared',{regroup:'test',batteryPercent:78,groupCount:2,
    joinRequest:'test',remaining:'4 km',minutes:'12 min',distance:'30 m',actionURL:'unsafe',viewerCount:5});
  for(const field of ['batteryPercent','charging','groupCount','joinRequest','viewerCount','actionURL','regroup'])
    assert(!(field in props),field);
  assert.equal(props.distance,'4 km');
  assert.equal(props.minutes,'12 min');
  assert.equal(props.remaining,props.distance);
});

test('the ride question has only a vehicle icon and optional display-only lock',()=>{
  const flags=previewOptions('riding-prompt');
  assert(flags.icon&&flags.lock&&!flags.ride&&!flags.eta&&!flags.timer&&!flags.range&&!flags.battery);
  const prompt=activityTestData('riding-prompt',{groupCount:1,regroup:'Alex',joinRequest:'Alex',
    batteryPercent:10,promptLockEnabled:true,promptLockTarget:'ride-prompt:lock:real'});
  assert.equal(prompt.regroup,undefined);assert.equal(prompt.joinRequest,undefined);
  assert.equal(prompt.groupCount,undefined);assert.equal(prompt.batteryPercent,undefined);
  assert.equal(prompt.promptLockEnabled,false);assert.equal(prompt.promptLockTarget,'ride-prompt:lock:demo');
  assert(!activityTestData('riding-prompt',{promptVehicleSymbol:'bicycle',promptLockTarget:'ride-prompt:lock:demo'}).promptLockTarget);
});

test('vehicle previews apply custom fields and pairing replaces the ordinary status',()=>{
  const flags=previewOptions('vehicle-connected',true);
  assert(flags.vehicle&&!flags.lock&&!flags.range&&!flags.battery&&!flags.icon&&!flags.ride);
  const sample={vehicleName:'My vehicle',remaining:'42 km',batteryPercent:40,regroup:'test',
    batterySymbol:'battery.100percent.bolt' as const,promptLockTarget:'ride-prompt:unlock:demo'};
  const normal=activityTestData('vehicle-connected',sample);
  assert.equal(normal.vehicleName,'My vehicle');assert.equal(normal.remaining,'42 km');
  assert.equal(normal.batteryPercent,40);assert.equal(normal.batterySymbol,sample.batterySymbol);
  assert.equal(normal.promptLockTarget,sample.promptLockTarget);assert(!normal.promptLockEnabled);
  const stale=activityTestData('vehicle-connected',{...sample,batteryOld:true});
  assert.equal(stale.remaining,'');assert.equal(stale.batterySymbol,'battery.50percent');
  const repair=activityTestData('vehicle-connected',{...sample,vehicleStatus:'pairing',retryTarget:'vehicle-retry:real'});
  assert.equal(repair.retryTarget,'vehicle-retry:demo');assert.equal(repair.vehicleName,sample.vehicleName);
  assert(!repair.promptLockTarget&&!repair.regroup&&!repair.remaining&&!repair.batteryPercent);
  assert.equal(maintenanceTarget(repair),undefined);assert.equal(maintenanceTarget(normal),undefined);
  function maintenanceTarget(props:typeof repair){return androidLiveContent('velunivo-test',props,'velunivo:///','Old','viewers').vehicleTarget;}
});

test('recording shows speed, elapsed time and distance while navigation shows turn and ETA',()=>{
  const recording=previewOptions('recording'),navigation=previewOptions('navigation');
  assert(recording.ride&&recording.timer&&!recording.turn&&!recording.eta&&recording.charging);
  assert(navigation.ride&&!navigation.timer&&navigation.turn&&navigation.eta&&navigation.charging);
  assert(!previewOptions('navigation',false,true).charging);
  const p=activityTestData('recording',{timer:'3:01',remaining:'1 km',distance:'15 km/h',joinRequest:'Test',approveTarget:'real'});
  assert.equal(p.timer,'3:01');assert.equal(p.minutes,'1 km');assert.equal(p.distance,'15 km/h');
  assert.notEqual(p.approveTarget,'real');
});

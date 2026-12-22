// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {needsPairing,vehicleActivityProps,vehicleActivityKey,remainingVehicleKm} from '../src/core/vehicleActivity';
import {androidLiveContent} from '../src/core/androidLiveUpdate';
import {activityTestData} from '../src/core/activityTestData';
import type {Association,BridgeSnapshot} from '../src/bluetooth/types';
import {defaultBluetoothPreferences as prefs} from '../src/bluetooth/preferences';
import type {Vehicle} from '../src/core/types';

const now=Date.now(),device={id:'mock',name:'ignored',services:[],rssi:null};
const association:Association={schema:1,vehicleId:'scooter',vehicleType:'electric_scooter',device,pluginId:'xiaomi-m365-v1',identity:{model:'Test'},associatedAt:now};
const vehicle={id:'scooter',name:'City Rider',rangeKm:40} as Vehicle;
const s:BridgeSnapshot={state:'connected',device,vehicleId:'scooter',pluginId:'xiaomi-m365-v1',message:'',
 capabilities:{commands:['lock'],fields:[],authentication:'test',limitations:[]},
 extensions:{locked:{value:false,unit:'boolean',source:'vehicle',timestamp:now}},
 fields:{speed:{value:0,unit:'m/s',source:'vehicle',timestamp:now},batteryPercent:{value:80,unit:'%',source:'vehicle',timestamp:now}}};

test('parked activity titles use the vehicle name, verified readings and estimated remaining distance',()=>{
 const p=vehicleActivityProps(s,association,vehicle,prefs,'km',false,now)!;
 assert.equal(p.turn,vehicle.name);assert.equal(p.batteryPercent,80);assert.equal(p.remaining,'≈ 32.0 km');
 assert.equal(p.promptLockTarget,'ride-prompt:lock:scooter');assert(p.promptLockEnabled);assert(!p.ridingPrompt);
 assert.equal(vehicleActivityKey(p),vehicleActivityKey({...p,updatedAt:now+50,batteryUpdatedAt:now+50}));
 const old=vehicleActivityProps(s,association,vehicle,prefs,'km',false,now+31000)!;
 assert(old.batteryOld);assert(!old.remaining&&!old.promptLockTarget);
 assert(!vehicleActivityProps(s,association,vehicle,{...prefs,visible:{batteryPercent:false}},'km',false,now)!.remaining);
 assert.equal(remainingVehicleKm({...vehicle,learnedRangeKm:24},50),12);
 assert.equal(remainingVehicleKm(vehicle,0),0);assert.equal(remainingVehicleKm(vehicle,101),undefined);
 assert.equal(remainingVehicleKm({...vehicle,rangeKm:null},80),undefined);
 assert(!vehicleActivityProps(s,association,vehicle,prefs,'km',true,now));
 for(const other of [{...s,simulated:true},{...s,vehicleId:'other'},{...s,device:undefined}])assert(!vehicleActivityProps(other,association,vehicle,prefs,'km',false,now));
});
test('rejected credentials replace the banner with a specific warning, no command or metric leaks to previews or spectators',()=>{
 const refused={...s,state:'error' as const,rePairRequired:true};
 assert(needsPairing(refused,association));assert(!needsPairing({...refused,simulated:true},association));
 const p=vehicleActivityProps(refused,association,vehicle,prefs,'km',true,now)!;
 assert(p.turn.includes('headlight'));assert.equal(p.retryLabel,'Retry now');assert(!p.promptLockTarget&&!p.batteryPercent);
 const live=androidLiveContent('velunivo-vehicle',p,'','Old','viewers');
 assert.equal(live.vehicleTarget,'vehicle-retry:scooter');
 for(const id of ['velunivo-test','velunivo-spectator'] as const)assert.equal(androidLiveContent(id,p,'','Old','viewers').vehicleTarget,undefined);
 assert(!activityTestData('vehicle-connected').promptLockEnabled);
});

test('only an unplanned same-device gap retains an action-free reconnecting status for 15 seconds',()=>{
 const dropped:BridgeSnapshot={...s,state:'disconnected',linkLostAt:now};
 for(const state of ['disconnected','connecting','reconnecting','authenticating','error'] as const){
  const message=vehicleActivityProps({...dropped,state},association,vehicle,prefs,'km',false,now+14999)!;
  assert.equal(message.vehicleStatus,'reconnecting');
  assert.equal(message.updatedAt,now);
  assert(!message.promptLockTarget&&!message.batteryPercent&&!message.profileTarget&&!message.retryTarget);
  const a=androidLiveContent('velunivo-vehicle',{...message,profileTarget:'vehicle-profile:2',profileLabel:'Work',promptLockTarget:'ride-prompt:lock:scooter',promptLockEnabled:true},'','','');
  assert(a.body.includes('Reconnecting'));
  assert(!a.vehicleTarget&&!a.profileTarget&&!a.chip);
 }
 assert.equal(vehicleActivityProps(dropped,association,vehicle,prefs,'km',false,now+15000),undefined);
 assert.equal(vehicleActivityProps(dropped,association,vehicle,prefs,'km',true,now),undefined);
 assert.equal(vehicleActivityProps({...dropped,linkLostAt:undefined},association,vehicle,prefs,'km',false,now),undefined);
 assert.equal(vehicleActivityProps(dropped,association,vehicle,{...prefs,autoReconnect:false},'km',false,now),undefined);
 assert.equal(vehicleActivityProps({...dropped,rePairRequired:true},association,vehicle,prefs,'km',false,now)?.vehicleStatus,'pairing');
 assert.equal(vehicleActivityProps({...dropped,simulated:true},association,vehicle,prefs,'km',false,now),undefined);
 assert.equal(vehicleActivityProps({...dropped,device:{...device,id:'other'}},association,vehicle,prefs,'km',false,now),undefined);
 assert.equal(activityTestData('vehicle-connected',{vehicleStatus:'reconnecting'}).promptLockTarget,undefined);
});

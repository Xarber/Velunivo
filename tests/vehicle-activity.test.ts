// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import {vehicleActivityPublisher} from '../src/core/vehicleActivityPublisher';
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

test('only an unplanned same-device gap retains an action-free reconnecting status for 6 seconds',()=>{
 const dropped:BridgeSnapshot={...s,state:'disconnected',linkLostAt:now};
 for(const state of ['disconnected','connecting','reconnecting','authenticating','error'] as const){
  const message=vehicleActivityProps({...dropped,state},association,vehicle,prefs,'km',false,now+5999)!;
  assert.equal(message.vehicleStatus,'reconnecting');
  assert.equal(message.updatedAt,now);
  assert(!message.promptLockTarget&&!message.batteryPercent&&!message.profileTarget&&!message.retryTarget);
  const a=androidLiveContent('velunivo-vehicle',{...message,profileTarget:'vehicle-profile:2',profileLabel:'Work',promptLockTarget:'ride-prompt:lock:scooter',promptLockEnabled:true},'','','');
  assert(a.body.includes('Reconnecting'));
  assert.equal(a.expiresAt,now+6000);
  assert(!a.vehicleTarget&&!a.profileTarget&&!a.chip);
 }
 assert.equal(vehicleActivityProps(dropped,association,vehicle,prefs,'km',false,now+6000),undefined);
 assert.equal(vehicleActivityProps(dropped,association,vehicle,prefs,'km',true,now),undefined);
 assert.equal(vehicleActivityProps({...dropped,linkLostAt:undefined},association,vehicle,prefs,'km',false,now),undefined);
 assert.equal(vehicleActivityProps(dropped,association,vehicle,{...prefs,autoReconnect:false},'km',false,now),undefined);
 assert.equal(vehicleActivityProps({...dropped,rePairRequired:true},association,vehicle,prefs,'km',false,now)?.vehicleStatus,'pairing');
 assert.equal(vehicleActivityProps({...dropped,simulated:true},association,vehicle,prefs,'km',false,now),undefined);
 assert.equal(vehicleActivityProps({...dropped,device:{...device,id:'other'}},association,vehicle,prefs,'km',false,now),undefined);
 assert.equal(activityTestData('vehicle-connected',{vehicleStatus:'reconnecting'}).promptLockTarget,undefined);
});

test('iOS keeps a short noninteractive bridge across Control Center and a locked reconnect',()=>{
 const gap:BridgeSnapshot={...s,state:'error',linkLostAt:now};
 const props=vehicleActivityProps(gap,association,vehicle,prefs,'km',false,now+5000,true)!;
 assert.equal(props.vehicleStatus,'reconnecting');
 assert.equal(props.updatedAt,now);
 assert(!props.profileTarget&&!props.promptLockTarget&&!props.batteryPercent);
 assert.equal(vehicleActivityProps(gap,association,vehicle,prefs,'km',false,now+6000,true),undefined);
 assert.equal(vehicleActivityProps(gap,association,vehicle,prefs,'km',true,now+2000,true),undefined);
 assert.equal(vehicleActivityProps(gap,association,vehicle,{...prefs,autoReconnect:false},'km',false,now+5,true),undefined);
 assert.equal(vehicleActivityProps({...s,connectedAt:now+65001},association,vehicle,prefs,'km',false,now+65001,true)?.vehicleStatus,'connected');
});

test('native publisher serializes updates and coalesces an obsolete end before reconnect',async()=>{
 const calls:string[]=[];
 let resolve!:(shown:boolean)=>void;
 const wait=new Promise<boolean>(done=>{resolve=done;});
 const connected=vehicleActivityProps(s,association,vehicle,prefs,'km',false,now)!;
 const gap=vehicleActivityProps({...s,state:'error',linkLostAt:now},association,vehicle,prefs,'km',false,now)!;
 const publish=vehicleActivityPublisher(async data=>{
  calls.push(data?.vehicleStatus??'end');
  if(calls.length===1)return wait;
  return !!data;
 },()=>now);
 const first=publish({foreground:false,props:gap});
 await publish({foreground:false});
 await publish({foreground:false,props:connected,connection:now+1});
 assert.deepEqual(calls,['reconnecting']);
 resolve(true);await first;
 await publish({foreground:false,props:connected,connection:now+1});
 assert.deepEqual(calls,['reconnecting','connected']);
 await publish({foreground:false,props:connected,connection:now+2});
 await publish({foreground:false});
 assert.deepEqual(calls,['reconnecting','connected','connected','end']);
});

test('failed presentation is retried on the next wake and foreground entry bypasses throttling',async()=>{
 let time=now,calls=0;
 const props=vehicleActivityProps(s,association,vehicle,prefs,'km',false,now)!;
 const send=vehicleActivityPublisher(async()=>{calls++;if(calls===1)throw Error('interrupted');return calls>=3;},()=>time);
 await send({props,foreground:false});
 await send({props,foreground:false});
 assert.equal(calls,1);
 time+=1500;
 await send({props,foreground:false});
 assert.equal(calls,2);
 await send({props,foreground:true});
 await send({props,foreground:true});
 assert.equal(calls,3);
});

test('only protected unlock actions open the foreground handoff',()=>{
 const message=vehicleActivityProps(s,association,vehicle,prefs,'km',false,now)!;
 const tap=(target:string,enabled=true)=>androidLiveContent('velunivo-vehicle',
  {...message,unlockOpensApp:enabled,promptLockTarget:target},'','','');
 assert.equal(tap('ride-prompt:unlock:scooter').openForUnlock,true);
 assert.equal(tap('ride-prompt:unlock:scooter',false).openForUnlock,false);
 assert.equal(tap('ride-prompt:lock:scooter').openForUnlock,false);
});

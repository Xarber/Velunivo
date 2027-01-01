import * as navigationHaptics from '../src/core/navigationHaptics';
import * as gpsSpeed from '../src/core/gpsSpeed';
import * as rerouting from '../src/core/rerouting';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as movement from '../src/core/movement';
import * as geo from '../src/core/geo';
import * as replayStreets from '../src/core/replayStreets';
import * as navigation from '../src/core/navigation';
import * as rideView from '../src/core/rideView';
import { createVehicle } from '../src/core/vehicles';
import { defaultNavigationOptions, Route } from '../src/core/types';
import { rideActivity } from '../src/core/liveActivity';

// Run the real subscription effect with controlled time/native boundaries.
// This catches dropped speech/activity delivery and accidental recording/GPS acquisition.
test('simulated fixes drive voice and activity while recording and real GPS stay untouched', async () => {
  let now=Date.now(), tick: (()=>void)|undefined, appChange: ((state:string)=>void)|undefined;
  let recordings=0, gpsRequests=0, pausedActivities=0, spoken=0, stopped=false;
  const updates: unknown[][]=[], effects:(()=>void)[]=[];
  const mocks: Record<string,unknown>={'../core/replayStreets':replayStreets,'./scratchMap':{useScratchSession:()=>()=>{}},
    './rideNotice':{notifyRideNotice:()=>{}},
    '../groups/locationPublisher':{publishGroupLocation:()=>{}},
    './watchLocation':{watchLocation:async()=>{gpsRequests++;throw new Error('Simulation must not watch GPS');}},
    react:{useState:(initial:unknown)=>[initial==='idle'?'simulation':initial,()=>{}],useRef:(initial:unknown)=>({current:initial}),useEffect:(fn:()=>void)=>effects.push(fn)},
    'react-native':{Platform:{OS:'ios'},AppState:{currentState:'active',addEventListener:(_name:string,fn:(state:string)=>void)=>{appChange=fn;return{remove(){}};}}},
    'expo-location':{requestForegroundPermissionsAsync:async()=>{gpsRequests++;return{status:'denied'};}},
    './backgroundLocation':{beginBackgroundLocation:async()=>{gpsRequests++;throw new Error('Simulation must not acquire background GPS');}},
    './directionsVoice':{speakDirection:async()=>{spoken++;},stopDirections:async()=>{}},
    './useNavigationActivity':{updateRideActivity:async(...args:unknown[])=>{updates.push(args);},markActivityPaused:async()=>{pausedActivities++;}},
    'expo-haptics':{ImpactFeedbackStyle:{Medium:'medium'},NotificationFeedbackType:{Error:'error'},impactAsync:async()=>{},notificationAsync:async()=>{}},'../core/navigationHaptics':navigationHaptics,'../core/gpsSpeed':gpsSpeed,'../core/rerouting':rerouting,'../core/movement':movement,'../core/rideView':rideView,'../core/navigation':navigation,'../core/geo':geo,
  };
  class Clock extends Date {static now(){return now;}}
  const context={exports:{},require:(name:string)=>{if(!(name in mocks))throw new Error(name);return mocks[name];},Date:Clock,setInterval:(fn:()=>void)=>{tick=fn;return 1;},clearInterval:()=>{stopped=true;},console};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/services/useRide.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
  const route={id:'test',coordinates:[[9,45],[9.003,45]],steps:[{index:1,text:'Turn right',sign:2}],distance:236,segments:[],details:{},name:'Test'} as unknown as Route;
  const api=context.exports as {useRide: (...args:unknown[])=>unknown};
  api.useRide(route,createVehicle('escooter','test'),{...defaultNavigationOptions,voice:true},()=>{recordings++;});
  const cleanups=effects.map(fn=>fn()).filter(fn=>typeof fn==='function') as unknown as (()=>void)[];
  const settle=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};await settle();
  assert.ok(tick);assert.ok(appChange);assert.ok(updates.length);
  appChange!('background');now+=20000;tick!();await settle();
  assert.ok(spoken>0,'simulation must speak an upcoming turn');
  assert.ok(updates.length>=2,'background callback must renew the activity while JS runs');
  assert.ok(updates.every(args=>args[5]===true),'activity must identify synthetic navigation');
  assert.equal(pausedActivities,0);assert.equal(recordings,0);assert.equal(gpsRequests,0);
  now+=40000;tick!();await settle();assert.equal(stopped,true,'arrival stops the simulator');
  for(const cleanup of cleanups)cleanup();
});

test('simulated Live Activity remains clearly labelled with normal navigation metrics',()=>{
  const route={coordinates:[[9,45],[9.003,45]],steps:[],segments:[],details:{},distance:236} as unknown as Route;
  const fix={coordinate:[9,45] as [number,number],accuracy:3,speed:5,timestamp:Date.now()};
  const g=navigation.guidance(route,fix),vehicle=createVehicle('escooter','test');
  const real=rideActivity(route,vehicle,defaultNavigationOptions,g,fix);
  const simulated=rideActivity(route,vehicle,defaultNavigationOptions,g,fix,true);
  assert.equal(simulated.turn,`Simulation · ${real.turn}`);
  assert.equal(simulated.arrival,real.arrival);assert.equal(simulated.remaining,real.remaining);assert.equal(simulated.minutes,real.minutes);
});

test('real GPS subscription keeps stationary progress still while delivering original recording samples',async()=>{
 const states:unknown[]=[], effects:(()=>void)[]=[], originals:unknown[]=[];
 let locationCallback:((p:unknown)=>void)|undefined;
 const mocks:Record<string,unknown>={'../core/replayStreets':replayStreets,'./scratchMap':{useScratchSession:()=>()=>{}},
  './rideNotice':{notifyRideNotice:()=>{}},
    '../groups/locationPublisher':{publishGroupLocation:()=>{}},
    './watchLocation':{watchLocation:async(_options:unknown,cb:(p:unknown)=>void)=>{locationCallback=cb;return{remove(){}};}},
  react:{useState:(initial:unknown)=>[initial==='idle'?'gps':initial,(value:unknown)=>{if(typeof value!=='function')states.push(value);}],useRef:(initial:unknown)=>({current:initial}),useEffect:(fn:()=>void)=>effects.push(fn)},
  'react-native':{Platform:{OS:'web'},AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},
  'expo-location':{Accuracy:{BestForNavigation:6},requestForegroundPermissionsAsync:async()=>({status:'granted'}),watchPositionAsync:async(_options:unknown,cb:(p:unknown)=>void)=>{locationCallback=cb;return{remove(){}};}},
  './backgroundLocation':{},'./directionsVoice':{stopDirections:async()=>{}},'./useNavigationActivity':{updateRideActivity:async()=>{},markActivityPaused:async()=>{}},
  'expo-haptics':{ImpactFeedbackStyle:{Medium:'medium'},NotificationFeedbackType:{Error:'error'},impactAsync:async()=>{},notificationAsync:async()=>{}},'../core/navigationHaptics':navigationHaptics,'../core/gpsSpeed':gpsSpeed,'../core/rerouting':rerouting,'../core/movement':movement,'../core/rideView':rideView,'../core/navigation':navigation,'../core/geo':geo,
 };
 const context={exports:{},require:(name:string)=>{if(!(name in mocks))throw new Error(name);return mocks[name];},Date,setInterval,clearInterval,console};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/services/useRide.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
 const route={coordinates:[[0,0],[.002,0]],steps:[],details:{}} as unknown as Route;
 (context.exports as {useRide:(...args:unknown[])=>unknown}).useRide(route,createVehicle('escooter','test'),{...defaultNavigationOptions,voice:false,backgroundNavigation:false},(raw:unknown)=>{originals.push(raw);});
 const cleanups=effects.map(fn=>fn()).filter(fn=>typeof fn==='function') as unknown as (()=>void)[];
 const settle=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};await settle();assert.ok(locationCallback);
 const now=Date.now();
 for(let i=0;i<12;i++){locationCallback!({coords:{longitude:(i===0?0:i%2?6:-6)/111195,latitude:0,accuracy:5,speed:0,heading:null},timestamp:now+i*1000});await settle();}
 const progress=states.filter(value=>value && typeof value==='object' && 'along' in value) as {along:number}[];
 assert.equal(progress.length,12);assert.ok(progress.every(g=>g.along===0));assert.equal(originals.length,12);
 assert.notEqual((originals[1] as {coordinate:number[]}).coordinate[0],0,'recording still receives the raw coordinate');
 locationCallback!({coords:{longitude:NaN,latitude:0,accuracy:5,speed:0,heading:null},timestamp:now+13000});await settle();
 assert.equal(states.filter(value=>value && typeof value==='object' && 'along' in value).length,12,'invalid coordinates cannot advance navigation');
 assert.equal(originals.length,13,'invalid readings are preserved only in raw recording data');
 for(const cleanup of cleanups)cleanup();
});


for(const platform of ['web','ios'])test(platform+' denied GPS warns first, cancels recording and closes navigation on acknowledgement',async()=>{
 const states:unknown[]=[],effects:(()=>void)[]=[];let notice:{title:string;message:string;confirm:()=>void}|undefined,cancelled=0,watched=0;
 const mocks:Record<string,unknown>={'../core/replayStreets':replayStreets,'./scratchMap':{useScratchSession:()=>()=>{}},
  './rideNotice':{notifyRideNotice:(value:typeof notice)=>{notice=value;}},
  react:{useState:(initial:unknown)=>[initial==='idle'?'gps':initial,(value:unknown)=>states.push(value)],useRef:(initial:unknown)=>({current:initial}),useEffect:(fn:()=>void)=>effects.push(fn)},
  'react-native':{Platform:{OS:platform},AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},
  './watchLocation':{watchLocation:async (_opts:unknown,_accept:unknown,fail:(message:string)=>void)=>{watched++;fail('Location permission denied');return{remove(){}};}},
  'expo-location':{Accuracy:{BestForNavigation:6},requestForegroundPermissionsAsync:async()=>({status:'denied'}),watchPositionAsync:async()=>{watched++;}},
  './backgroundLocation':{},'./directionsVoice':{stopDirections:async()=>{}},'./useNavigationActivity':{},
  'expo-haptics':{ImpactFeedbackStyle:{Medium:'medium'},NotificationFeedbackType:{Error:'error'},impactAsync:async()=>{},notificationAsync:async()=>{}},'../core/navigationHaptics':navigationHaptics,'../core/gpsSpeed':gpsSpeed,'../core/rerouting':rerouting,'../core/movement':movement,'../core/rideView':rideView,'../core/navigation':navigation,'../core/geo':geo,
 };
 const context={exports:{},require:(name:string)=>mocks[name],Date,setInterval,clearInterval,console};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/services/useRide.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
 (context.exports as {useRide:(...args:unknown[])=>unknown}).useRide({coordinates:[[0,0],[.002,0]],steps:[],details:{}},createVehicle('escooter','test'),defaultNavigationOptions,undefined,()=>cancelled++);
 const cleanups=effects.map(fn=>fn()).filter(fn=>typeof fn==='function') as unknown as (()=>void)[];
 for(let i=0;i<10;i++)await Promise.resolve();
 assert.equal(cancelled,1);assert.equal(watched,platform==="web"?1:0);assert.equal(notice?.title,'GPS permission is off');assert.ok(!states.includes('idle'));
 notice!.confirm();assert.ok(states.includes('idle'));for(const cleanup of cleanups)cleanup();
});

import {vehicleReconnectWindow} from '../src/core/vehicleActivity';
import {ridingPromptProps} from '../src/core/ridingPrompt';
import {activityTestData} from '../src/core/activityTestData';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function harness() {
 const layouts=new Map<string,(props:any,environment:any)=>any>();
 const extras={batteryPercent:56,viewerCount:2};
 const factories=new Map<string,{instances:{end:(policy:string)=>Promise<void>}[];starts:unknown[][]}>();
 const effects:(()=>unknown)[]=[],cleanups:(()=>void)[]=[];
 const updates:unknown[]=[];
 let timeout:(()=>void)|undefined;
 const state={currentState:'active',addEventListener:()=>({remove(){}})};
 const mocks:Record<string,unknown>={'../core/vehicleActivity':{vehicleReconnectWindow},'../core/ridingPrompt':{ridingPromptProps},'../bluetooth/service':{bluetoothBridge:{association:()=>undefined,getSnapshot:()=>({state:'idle',fields:{},extensions:{},message:''})}},'../core/activityTestData':{activityTestData},'../i18n/core':{t:(s:string)=>s},'./activityExtras':{currentActivityExtras:()=>extras,profileActivityFields:()=>({})},react:{useEffect:(fn:()=>unknown)=>effects.push(fn),useRef:(value:unknown)=>({current:value}),useState:()=>['',()=>{}],createElement:(type:unknown,props:unknown,...children:unknown[])=>({type,props,children})},'react-native':{AppState:state},'./activityInstallation':{inspectActivityInstallation:()=>null},'../core/activityDiagnostics':{activityDiagnosis:()=>''},'@expo/ui/swift-ui':{Image:'Image',Text:'Text',VStack:'VStack',HStack:'HStack',Button:'Button'},'@expo/ui/swift-ui/modifiers':{font:()=>({}),foregroundStyle:()=>({}),padding:()=>({}),buttonStyle:()=>({}),tint:()=>({})},'../core/liveActivity':{rideActivity:()=>({turn:'turn'})},'../core/navigation':{},'expo-widgets':{createLiveActivity:(name:string,layout:(props:any,environment:any)=>any)=>{layouts.set(name,layout);
  const f={instances:[] as {end:(policy:string)=>Promise<void>}[],starts:[] as unknown[][]};factories.set(name,f);
  return {getInstances:()=>f.instances,start:(...args:unknown[])=>{f.starts.push(args);const live={getId:()=>name+'-'+f.starts.length,update:async(value:unknown)=>{updates.push(value);},end:async(policy:string)=>{assert.equal(policy,'immediate');f.instances=f.instances.filter(i=>i!==live);}};f.instances.push(live);return live;}};}}};
 const context={exports:{},require:(name:string)=>{assert.ok(name in mocks,name);return mocks[name];},setTimeout:(fn:()=>void)=>{timeout=fn;return 1;},clearTimeout:()=>{timeout=undefined;},Date};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/services/useNavigationActivity.ios.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,context);
 return {layouts,extras,api:context.exports as {syncVehicleActivity:(p?:any)=>Promise<boolean>;hasVehicleActivity:()=>boolean;useRecordingActivity:(active:boolean,props:any)=>unknown;updateRecordingActivity:(props:any)=>Promise<void>;showRidingPromptActivity:(vehicleId?:string)=>Promise<boolean>;stopRidingPromptActivity:()=>Promise<void>;markActivityPaused:()=>Promise<void>;updateRideActivity:(...args:any[])=>Promise<void>;startTestLiveActivity:(kind?:'navigation'|'recording'|'shared',overrides?:any)=>Promise<{activeCount:number}>;stopTestLiveActivity:()=>Promise<void>},factories,state,updates,runEffects:()=>{for(const effect of effects.splice(0)){const cleanup=effect();if(typeof cleanup==='function')cleanups.push(cleanup as ()=>void);}},cleanup:()=>cleanups.forEach(fn=>fn()),expire:()=>timeout?.()};
}
test('temporary activity uses a separate factory and never ends a real navigation activity',async()=>{
 const h=harness(),ride=h.factories.get('VelunivoNavigation')!,demo=h.factories.get('VelunivoNavigationTest')!;
 ride.instances.push({end:async()=>{throw new Error('Test touched the active ride');}});
 assert.equal((await h.api.startTestLiveActivity()).activeCount,2);
 assert.match((demo.starts[0][0] as {turn:string}).turn,/Live Activity test/);
 await h.api.startTestLiveActivity();assert.equal(demo.instances.length,1);
 await h.api.stopTestLiveActivity();assert.equal(demo.instances.length,0);assert.equal(ride.instances.length,1);
});
test('activity test requires foreground and cleans up its own activity on timeout',async()=>{
 const h=harness();h.state.currentState='background';
 await assert.rejects(h.api.startTestLiveActivity(),/Open the app/);
 assert.equal(h.factories.get('VelunivoNavigationTest')!.starts.length,0);
 h.state.currentState='active';await h.api.startTestLiveActivity();h.expire();
 for(let i=0;i<5;i++)await Promise.resolve();
 assert.equal(h.factories.get('VelunivoNavigationTest')!.instances.length,0);
});

test('Lock Screen and expanded island render battery and spectators, and omit unavailable badges',()=>{
 const h=harness(),layout=h.layouts.get('VelunivoNavigation')!;
 const base={turn:'turn',distance:'100 m',arrival:'10:00',minutes:'5 min',remaining:'1 km',symbol:'arrow.up'};
 const visible=layout({...base,batteryPercent:56,batterySymbol:'battery.50percent',viewerCount:2},{isLuminanceReduced:false});
 for(const area of ['banner','expandedBottom']){const json=JSON.stringify(visible[area]);assert.match(json,/battery.50percent/);assert.match(json,/eye.fill/);assert.match(json,/56/);}
 const absent=layout(base,{isLuminanceReduced:false});assert.doesNotMatch(JSON.stringify(absent.banner),/battery\.|person.fill/);
});
test('background GPS activity update retains current local battery and spectator fields',async()=>{
 const h=harness();let received:any;h.factories.get('VelunivoNavigation')!.instances.push({end:async()=>{},update:async(props:any)=>{received=props;}} as any);
 await h.api.updateRideActivity({}, {id:'vehicle'}, {liveActivities:true}, {arrived:false}, {timestamp:Date.now()});
 assert.equal(received.batteryPercent,56);assert.equal(received.viewerCount,2);assert.equal(received.turn,'turn');
});

test('paused guidance preserves last battery and spectators and marks the battery old',async()=>{const h=harness();let received:any;h.factories.get('VelunivoNavigation')!.instances.push({end:async()=>{},update:async(props:any)=>{received=props;}} as any);await h.api.updateRideActivity({}, {id:'vehicle'}, {liveActivities:true}, {arrived:false}, {timestamp:Date.now()});await h.api.markActivityPaused();assert.equal(received.batteryPercent,56);assert.equal(received.viewerCount,2);assert.equal(received.batteryOld,true);});
test('recording activity uses its own factory and eye/people badges remain distinct',()=>{
 const h=harness();assert(h.factories.has('VelunivoRecording'));const layout=h.layouts.get('VelunivoRecording')!;const text=JSON.stringify(layout({recording:true,turn:'Recording trip',distance:'20 km/h',arrival:'Trip time · 10:00',minutes:'3 km',remaining:'Travelled',groupCount:3,viewerCount:2},{}));assert(text.includes('person.2.fill'));assert(text.includes('eye.fill'));assert(!text.includes(' arrival'));assert(text.includes('Recording trip'));
});

test('expanded Island keeps maneuver and distance together on the left without duplicating the distance',()=>{const h=harness(),layout=h.layouts.get('VelunivoNavigation')!;const view=layout({turn:'Turn right',distance:'100 m',arrival:'10:00',minutes:'5 min',remaining:'1 km',symbol:'arrow.turn.up.right'},{});assert.equal(view.expandedLeading.type,'VStack');assert.match(JSON.stringify(view.expandedLeading),/arrow.turn.up.right/);assert.match(JSON.stringify(view.expandedLeading),/100 m/);assert.doesNotMatch(JSON.stringify(view.expandedTrailing),/100 m/);assert.equal(view.compactTrailing.children[0],'100 m');});

test('recording Island uses a record symbol and duration on the opposite side',()=>{const h=harness(),layout=h.layouts.get('VelunivoRecording')!;const view=layout({recording:true,symbol:'record.circle',distance:'25 km/h',timer:'12:34',turn:'Recording trip',arrival:'Trip time · 12:34',minutes:'2 km',remaining:'Travelled'},{});assert.match(JSON.stringify(view.compactLeading),/record.circle/);assert.equal(view.compactTrailing.children[0],'12:34');assert.match(JSON.stringify(view.expandedTrailing),/12:34/);assert.doesNotMatch(JSON.stringify(view.expandedLeading),/25 km/);});

 test('all three developer activity choices reach the isolated native test factory',async()=>{const h=harness(),f=h.factories.get('VelunivoNavigationTest')!;await h.api.startTestLiveActivity('recording',{timer:'03:45'});assert.equal((f.starts.at(-1)![0] as any).timer,'03:45');assert.equal((f.starts.at(-1)![0] as any).recording,true);await h.api.startTestLiveActivity('shared');assert.equal((f.starts.at(-1)![0] as any).batteryPercent,undefined);assert.equal((f.starts.at(-1)![0] as any).viewerCount,undefined);assert.equal((f.starts.at(-1)![0] as any).symbol,'flag.fill');await h.api.stopTestLiveActivity();});

test('riding prompt starts in foreground, updates the existing instance in background, and never starts a new background activity',async()=>{const h=harness(),f=h.factories.get('VelunivoRidingPrompt')!;h.state.currentState='background';assert.equal(await h.api.showRidingPromptActivity(),false);assert.equal(f.starts.length,0);h.state.currentState='active';assert.equal(await h.api.showRidingPromptActivity(),true);assert.equal((f.starts[0][0] as any).ridingPrompt,true);h.state.currentState='background';assert.equal(await h.api.showRidingPromptActivity(),true);assert.equal(f.starts.length,1);await h.api.stopRidingPromptActivity();assert.equal(f.instances.length,0);});
test('riding prompt exposes the two explicit user actions and developer preview is isolated',async()=>{const h=harness(),layout=h.layouts.get('VelunivoRidingPrompt')!;const data=activityTestData('riding-prompt');const prompt=layout(data,{});assert.equal(prompt.compactTrailing,null);assert.equal(prompt.expandedLeading,null);assert.match(JSON.stringify(prompt.expandedBottom),/scooter/);const rendered=JSON.stringify(prompt);assert.match(rendered,/ride-prompt:record/);assert.match(rendered,/ride-prompt:search/);await h.api.startTestLiveActivity('riding-prompt' as any);assert.equal((h.factories.get('VelunivoNavigationTest')!.starts.at(-1)![0] as any).ridingPrompt,true);});

test('a foreground-armed prompt promotes to recording in background without requesting a second activity',async()=>{const h=harness();await h.api.showRidingPromptActivity();const pending=h.factories.get('VelunivoRidingPrompt')!;h.state.currentState='background';h.api.useRecordingActivity(true,{recording:true,symbol:'record.circle',timer:'00:10',turn:'Recording trip',distance:'',arrival:'',minutes:'',remaining:''});h.runEffects();assert.equal(h.factories.get('VelunivoRecording')!.starts.length,0);assert.equal((h.updates.at(-1) as any).recording,true);await h.api.stopRidingPromptActivity();assert.equal(pending.instances.length,1,'idle prompt cleanup must not terminate a recording');await h.api.updateRecordingActivity({recording:true,timer:'00:20'});assert.equal((h.updates.at(-1) as any).timer,'00:20');h.cleanup();assert.equal(pending.instances.length,0);});
test('parked scooter uses its own activity, yields to motion or a real recording and never requests a cold background start',async()=>{
 const h=harness(),f=h.factories.get('VelunivoVehicle')!,props=activityTestData('vehicle-connected');
 h.state.currentState='background';assert.equal(await h.api.syncVehicleActivity(props),false);
 h.state.currentState='active';assert(await h.api.syncVehicleActivity(props));assert(h.api.hasVehicleActivity());
 h.state.currentState='background';
 assert(await h.api.syncVehicleActivity(activityTestData('vehicle-pairing')));assert.equal((h.updates.at(-1) as any).vehicleStatus,'pairing');
 assert(await h.api.syncVehicleActivity(props));assert(await h.api.showRidingPromptActivity());
 await h.api.syncVehicleActivity(props);
 assert.equal((h.updates.at(-1) as any).ridingPrompt,true);
 await h.api.stopRidingPromptActivity();assert.equal((h.updates.at(-1) as any).vehicleStatus,'connected');
 h.api.useRecordingActivity(true,activityTestData('recording'));h.runEffects();await h.api.syncVehicleActivity();
 assert.equal(h.factories.get('VelunivoRecording')!.starts.length,0);assert.equal(f.starts.length,1);assert.equal(f.instances.length,1);
 assert.equal((h.updates.at(-1) as any).recording,true);h.cleanup();assert.equal(f.instances.length,0);
});

test('brief loss restores the existing vehicle activity in background and a full disconnect ends it',async()=>{
 const h=harness(),f=h.factories.get('VelunivoVehicle')!;
 const connected=activityTestData('vehicle-connected');
 const lost=activityTestData('vehicle-connected',{vehicleStatus:'reconnecting'});
 assert.equal(await h.api.syncVehicleActivity(lost),false);
 assert.equal(f.starts.length,0);
 assert(await h.api.syncVehicleActivity(connected));
 const original=f.instances[0];
 h.state.currentState='background';
 assert(await h.api.showRidingPromptActivity());
 assert(await h.api.syncVehicleActivity(lost));
 await h.api.stopRidingPromptActivity();
 assert.equal((h.updates.at(-1) as any).vehicleStatus,'reconnecting');
 assert(await h.api.syncVehicleActivity({...connected,batteryPercent:61}));
 assert.equal((h.updates.at(-1) as any).batteryPercent,61);
 assert.equal(f.instances[0],original);assert.equal(f.starts.length,1);
 await h.api.syncVehicleActivity();
 assert.equal(f.instances.length,0);
 assert.equal(await h.api.syncVehicleActivity(connected),false);
 h.state.currentState='active';
 assert(await h.api.syncVehicleActivity(connected));assert.equal(f.starts.length,2);
});

test('expired reconnect messages cannot bring back a ghost activity',async()=>{
 const h=harness(),f=h.factories.get('VelunivoVehicle')!;
 assert(await h.api.syncVehicleActivity(activityTestData('vehicle-connected')));
 h.state.currentState='background';
 assert.equal(await h.api.syncVehicleActivity({...activityTestData('vehicle-connected',{vehicleStatus:'reconnecting'}),reconnectUntil:Date.now()-1}),false);
 assert.equal(f.instances.length,0);
});

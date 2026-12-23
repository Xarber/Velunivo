// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import type {LocationObject} from 'expo-location';
import type {BridgeSnapshot,ProtocolSession} from '../src/bluetooth/types';
import {clearVehiclePosition,createParkingCheck,recentVehiclePosition,observeVehiclePosition} from '../src/services/vehiclePosition';
import {NEAR_DBM,Position,ProximityDetector,resolveTrustedStop,trustedStopStatus} from '../src/bluetooth/plugins/proximityPolicy';
import {canRequestLock,lockReading,lockSpeedAllowed} from '../src/bluetooth/plugins/m365ControlPolicy';
import {createExtendedRange,defaultLimits,readLimits,withinStationarySpeed} from '../src/bluetooth/plugins/stationaryLimits';
import {createVehicleAction} from '../src/bluetooth/plugins/vehicleAction';
const settings={lockFar:true,unlockNear:true,trusted:[{placeId:'home',radius:50,proximity:false}]};
const places=[{id:'home',name:'Home',address:'',coordinate:[12,42] as [number,number]}];
const fix=(latitude=42):Position=>({coordinate:[12,latitude],accuracy:4,timestamp:Date.now()});

test('parking at home refreshes only missing, imprecise, old or borderline positions',async()=>{
  let requests=0;
  const refresh=async()=>{requests++;return fix();};
  for(const sample of [undefined,fix(42.00044),{...fix(),accuracy:51},{...fix(),timestamp:Date.now()-40000}]){
    const result=await resolveTrustedStop(settings,places,sample,false,refresh);
    assert.equal(result.status,'inside');
  }
  assert.equal((await resolveTrustedStop(settings,places,fix(),false,refresh)).status,'inside');
  assert.equal((await resolveTrustedStop(settings,places,fix(42.001),false,refresh)).status,'outside');
  assert.equal((await resolveTrustedStop(settings,places,undefined,true,refresh)).status,'outside');
  assert.equal((await resolveTrustedStop(settings,[],undefined,false,refresh)).status,'outside');
  assert.equal(requests,4);
  const also={...settings,trusted:[{...settings.trusted[0],proximity:true}]};
  assert.equal((await resolveTrustedStop(also,places,undefined,true,refresh)).status,'inside');
  assert.equal((await resolveTrustedStop(also,places,undefined,true,async()=>{throw new Error('denied');})).status,'uncertain');
  assert.equal(trustedStopStatus(also,places,fix(42.00044),true),'uncertain');
  assert.equal(trustedStopStatus(also,places,{...fix(),coordinate:[NaN,42]},false),'uncertain');
});

test('one shot is shared, ignores late, cached and synthetic fixes and never feeds location sharing',async()=>{
  clearVehiclePosition();
  let requests=0,complete!:(p:LocationObject)=>void;
  const now=Date.now();
  const data={coords:{latitude:42,longitude:12,accuracy:3},timestamp:now} as LocationObject;
  const read=createParkingCheck(async()=>{requests++;return data;});
  const [yes,no]=await Promise.all([read(now-1000),read(now+2000)]);
  assert.equal(requests,1);assert.equal(yes?.accuracy,3);assert.equal(no,undefined);
  for(const bad of [{mocked:true},{timestamp:now-6000},{timestamp:now+20000}])
    assert.equal(await createParkingCheck(async()=>({...data,...bad}))(now-8000),undefined);
  assert.equal(await createParkingCheck(()=>new Promise(r=>{complete=r;}),5)(now),undefined);
  complete(data);
  assert.equal(await createParkingCheck(async()=>{throw new Error('denied');})(now),undefined);
  assert.equal(recentVehiclePosition(0),undefined);
  observeVehiclePosition({...data,timestamp:now-9500});
  assert.equal(await createParkingCheck(async()=>undefined)(now-12000),undefined);
  const fallback=await createParkingCheck(async()=>{
    observeVehiclePosition({...data,timestamp:Date.now()});
    return undefined;
  })(now-12000);
  assert.deepEqual(fallback?.coordinate,[12,42]);
  clearVehiclePosition();
});

function snapshot(time=Date.now(),level=-70,locked=false,speed=0):BridgeSnapshot{
  return {state:'connected',message:'',vehicleId:'one',connectedAt:time-200000,pluginId:'xiaomi-m365-v1',
    capabilities:{fields:['speed','signal'],commands:['lock','unlock'],authentication:'test',limitations:[]},
    fields:{signal:{value:level,timestamp:time,unit:'dBm',source:'vehicle'},speed:{value:speed,timestamp:time,unit:'m/s',source:'vehicle'}},
    extensions:{locked:{value:locked,unit:'boolean',timestamp:time,source:'vehicle'}}};
}

test('approach works without perfect bars or a distinct speed reading for each real RSSI sample',()=>{
  const t=Date.now();
  const d=new ProximityDetector();
  for(const [i,level] of [-70,-55,-52,-53].entries()){
    const n=t+1300*i;
    const s=snapshot(n,level,true);
    s.connectedAt=t-10000;
    s.fields.speed!.timestamp=t-8000;
    assert.equal(d.observe(s,'one',n),i===3?'unlock':undefined);
    assert.equal(d.observe(s,'one',n+25),undefined);
  }
  assert.equal(NEAR_DBM,-55);
  const held=new ProximityDetector();
  const s=snapshot(t,-41,true);
  for(let i=0;i<5;i++){
    s.fields.signal!.timestamp=t+i*1500;
    assert.equal(held.observe(s,'one',t+i*1500),undefined);
  }
});

test('stationary thresholds keep automatic controls conservative and extended limits local and temporary',()=>{
  const gate=createExtendedRange();
  let updates=0;
  const unsubscribe=gate.subscribe(()=>updates++);
  const stored={...defaultLimits,wheelLimitKmh:10};
  assert(!gate.setOverride('a','lockLimitKmh',7));assert.equal(gate.maximum(),5);
  assert.equal(gate.current('a',stored).wheelLimitKmh,5);
  gate.set(true);assert(gate.enabled());assert.equal(gate.maximum(),10);
  assert(gate.setOverride('a','lockLimitKmh',10));assert(gate.setOverride('a','unlockLimitKmh',8));
  assert.equal(gate.current('a',stored).lockLimitKmh,10);
  assert.equal(gate.current('b',stored).lockLimitKmh,2);
  assert(gate.setOverride('a','unlockLimitKmh',3));
  assert.equal(gate.current('a',stored).unlockLimitKmh,2);
  assert(!gate.setOverride('a','lockLimitKmh',11));gate.set(false);gate.set(false);unsubscribe();
  assert.equal(updates,5);
  assert.equal(gate.current('a',stored).lockLimitKmh,2);
  assert.deepEqual(readLimits({lockLimitKmh:11,unlockLimitKmh:-1,speedLimitKmh:NaN,wheelLimitKmh:1.9}),defaultLimits);
  assert(withinStationarySpeed(0,0));assert(!withinStationarySpeed(.01,0));
  const now=Date.now(),s=snapshot(now,-62,false,3/3.6);
  s.controlLimits={...defaultLimits,lockLimitKmh:0,unlockLimitKmh:3};
  assert(!lockSpeedAllowed(s,now,true));assert(lockSpeedAllowed(s,now,false));
  assert(!lockSpeedAllowed(s,now,false,true));assert(!canRequestLock(s,true,now));
  assert(canRequestLock(s,false,now));assert(canRequestLock(s,true,now+3100));
  assert(!lockSpeedAllowed(s,now+3100,false));assert(!canRequestLock({...s,simulated:true},true,now));
  assert(!canRequestLock({...s,controlLimits:null},false,now));
  assert.equal(lockReading(s,now+31000),undefined);
  assert.equal(lockReading(s,now-1),undefined);
  assert.equal(lockReading(s,now),false);
  assert(canRequestLock({...s,fields:{}},true,now));
});

test('Live Activity refreshes expired background readings before acting and confirms the actual lock state',async()=>{
  let s=snapshot(Date.now()-60000),riding=false,commandCount=0,refreshCount=0;
  const connected=s.connectedAt;
  let speed=0,blocked=false,ignore=false;
  const session:ProtocolSession={identity:{serial:'synthetic',model:'test'},capabilities:s.capabilities!,close:async()=>{},
    async refreshTelemetry(){
      refreshCount++;
      if(blocked)return;
      s={...snapshot(Date.now(),-66,!!s.extensions.locked.value,speed),connectedAt:connected};
    }};
  const action=createVehicleAction({
    getSnapshot:()=>s,verifiedM365:id=>id==='one'?session:undefined,
    setLocked:async(_,locked,valid)=>{
      assert(valid?.());commandCount++;
      if(!ignore)s.extensions.locked={...s.extensions.locked,value:locked,timestamp:Date.now()};
    },
  },()=>riding);
  const lock='ride-prompt:lock:one';
  await action(lock);
  assert.equal(commandCount,1);assert.equal(refreshCount,1);
  await action(lock);assert.equal(commandCount,1);
  await action('ride-prompt:unlock:one');assert.equal(commandCount,2);
  riding=true;await assert.rejects(action(lock));riding=false;
  await assert.rejects(action('ride-prompt:lock:other'));
  await assert.rejects(action('bad'));
  await assert.rejects(action(lock,Date.now()-9000));
  assert.equal(refreshCount,1,'recent readings need no new probe');
  speed=2;s.fields.speed!.value=speed;await assert.rejects(action(lock));speed=0;
  s=snapshot(Date.now()-60000);blocked=true;await assert.rejects(action(lock));blocked=false;
  assert.equal(commandCount,2);
  s.connectedAt=connected;
  ignore=true;
  const tap=action(lock);
  await assert.rejects(action(lock));await assert.rejects(tap);
  assert.equal(commandCount,3);
  assert.equal(lockReading(s),false);
});

test('walking and a steady radio trend trigger earlier, within the selected controller limit',()=>{
  const now=Date.now();
  function sample(signals:number[],walking=true,locked=false,speed=1.5/3.6,max=2) {
    const detector=new ProximityDetector();
    return signals.map((value,i)=>{
      const time=now+i*1250,s=snapshot(time,value,locked,speed);
      s.connectedAt=now;s.controlLimits={...defaultLimits,lockLimitKmh:max,unlockLimitKmh:max};
      return detector.observe(s,'one',time,walking);
    });
  }
  assert.deepEqual(sample([-56,-62,-71]),[undefined,undefined,'lock']);
  assert.deepEqual(sample([-79,-67,-54],true,true),[undefined,undefined,'unlock']);
  assert.deepEqual(sample([-50,-51,-48],true,true),[undefined,undefined,'unlock']);
  for(const result of [
    sample([-56,-62,-71],false),sample([-60,-55,-80]),sample([-55,-60,-71],true,false,1),
    sample([-55,-60,-71],true,false,1/3.6,0),sample([-79,-67,-54],true,true,1.5/3.6,1),
    sample([-50,-51,-48],false,true),sample([-79,-67,-61],true,true),
  ])assert(result.every(action=>action===undefined));
});

test('walking uses two recent, accurate OS speeds only, and clears on a stop',async()=>{
  const {recentWalking}=await import('../src/services/vehiclePosition');
  const now=Date.now();
  const post=(offset:number,speed:number,accuracy=4)=>observeVehiclePosition({
    timestamp:now+offset,coords:{latitude:42,longitude:12,accuracy,speed},
  } as LocationObject,now+offset);
  clearVehiclePosition();
  post(0,1.2);assert(!recentWalking(now,now));
  post(1200,1);assert(recentWalking(now,now+1200));assert(!recentWalking(now+1,now+1200));
  assert(!recentWalking(now,now+6000));
  post(2500,0);assert(!recentWalking(now,now+2500));
  post(3800,1,44);post(5000,1);assert(!recentWalking(now,now+5000));
  clearVehiclePosition();
});

test('recent nonzero scooter speed can authorize lock and unlock without a redundant refresh',async()=>{
  let s=snapshot(Date.now()-1200,-52,false,1/3.6);
  const session:ProtocolSession={identity:{serial:'synthetic',model:'test'},capabilities:s.capabilities!,close:async()=>{},
    async refreshTelemetry(){assert.fail('duplicate read');}};
  const run=createVehicleAction({
    getSnapshot:()=>s,verifiedM365:()=>session,setLocked:async(_,locked,valid)=>{
      assert(valid?.());s={...s,extensions:{locked:{...s.extensions.locked,value:locked,timestamp:Date.now()}}};
    },
  },()=>false);
  await run('ride-prompt:lock:one');assert(lockReading(s));
  await run('ride-prompt:unlock:one');assert.equal(lockReading(s),false);
});


test('an older inside parking fix protects home when an indoor refresh fails, outside requires fresh evidence',async()=>{
  const past={...fix(),timestamp:Date.now()-19000};
  const poor={...fix(),accuracy:75};
  const denied=async()=>undefined;
  const resolve=(saved:Position,fresh?:Position)=>resolveTrustedStop(settings,places,saved,false,async()=>fresh);
  assert.equal((await resolve(past)).status,'inside');
  assert.equal((await resolve(past,poor)).status,'inside');
  assert.equal((await resolve(past,fix(42.001))).status,'outside');
  assert.equal((await resolve({...fix(42.001),timestamp:past.timestamp})).status,'uncertain');
  assert.equal((await resolveTrustedStop(settings,places,{...fix(),timestamp:Date.now()-31000},false,denied)).status,'uncertain');
  assert.equal((await resolve({...fix(42.001),timestamp:past.timestamp},fix())).status,'inside');
});

test('parking shares late watcher fixes, retries a borderline result and stops waiting after settling',async()=>{
  clearVehiclePosition();
  let requests=0;
  const raw=(latitude:number)=>({timestamp:Date.now(),coords:{latitude,longitude:12,accuracy:4}} as LocationObject);
  const read=createParkingCheck(async()=>raw(++requests===1?42.00044:42.001),2000,2);
  const checked=await resolveTrustedStop(settings,places,undefined,false,accept=>read(0,accept));
  assert.equal(checked.status,'outside');
  assert.equal(requests,2);
  assert.equal(recentVehiclePosition(0),undefined);
  let deliver!:(point:LocationObject)=>void;
  const waiting=createParkingCheck(()=>new Promise(resolve=>{deliver=resolve;}),1000,2)(0);
  await Promise.resolve();
  observeVehiclePosition(raw(42));
  assert.deepEqual((await waiting)?.coordinate,[12,42]);
  deliver(raw(42.002));
  await Promise.resolve();
  assert.deepEqual(recentVehiclePosition(0)?.coordinate,[12,42]);
  clearVehiclePosition();
});

test('walking away reacts to the third distinct signal or its late step confirmation, once only',()=>{
  const t=Date.now();
  function trial(walking:boolean,signals:number[],delay=500){
    const detector=new ProximityDetector();
    const samples=signals.map((db,index)=>({...snapshot(t+index*delay,db),connectedAt:t-5000}));
    const actions=samples.map((sample,i)=>detector.observe(sample,'one',t+i*delay,walking));
    const last=samples[samples.length-1],at=t+(samples.length-1)*delay;
    return {detector,actions,at,last};
  }
  assert.deepEqual(trial(true,[-54,-61,-67]).actions,[undefined,undefined,'lock']);
  assert.deepEqual(trial(false,[-59,-68,-79]).actions,[undefined,undefined,'lock']);
  for(const a of [trial(false,[-54,-61,-67]),trial(true,[-54,-55,-80]),trial(true,[-56,-70,-69]),
    trial(true,[-54,-61,-67],250),trial(false,[-60,-64,-73])])
    assert(a.actions.every(value=>value===undefined));
  const {detector,actions,last,at}=trial(false,[-54,-61,-67]);
  assert(actions.every(value=>value===undefined));
  assert.equal(detector.observe(last,'one',at+100,true),'lock');
  assert.equal(detector.observe(last,'one',at+150,true),undefined);
  for(const danger of ['moving','locked','late','disconnected','new session'] as const){
    const {detector,last,at}=trial(false,[-54,-61,-67]);
    if(danger==='moving')last.fields.speed!.value=2;
    if(danger==='locked')last.extensions.locked!.value=true;
    if(danger==='disconnected')last.state='disconnected';
    if(danger==='new session')last.connectedAt=at;
    assert.equal(detector.observe(last,'one',at+(danger==='late'?2100:100),true),undefined,danger);
  }
});

test('foreground-only unlock is rechecked at the write and leaves locking alone',async()=>{
  let foreground=false;
  const s=snapshot(Date.now(),-45,true);
  const session={identity:{serial:'one',model:'test'},close:async()=>{},capabilities:s.capabilities!};
  let writes=0,hideDuringWrite=true;
  const run=createVehicleAction({
    getSnapshot:()=>s,verifiedM365:()=>session,
    setLocked:async(_,locked,valid)=>{
      if(hideDuringWrite)foreground=false;
      if(!valid?.())throw Error('background');
      writes++;
      s.extensions.locked={...s.extensions.locked,value:locked,timestamp:Date.now()};
    },
  },()=>false,()=>foreground);
  await assert.rejects(run('ride-prompt:unlock:one'));
  foreground=true;await assert.rejects(run('ride-prompt:unlock:one'),/background/);
  assert.equal(writes,0);assert(lockReading(s));
  foreground=true;hideDuringWrite=false;await run('ride-prompt:unlock:one');
  foreground=false;await run('ride-prompt:lock:one');assert(lockReading(s));assert.equal(writes,2);
});

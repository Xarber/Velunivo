// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {boundedSignal,installProximityMonitor} from '../src/bluetooth/plugins/proximityMonitor';
import {createProximityWake} from '../src/bluetooth/plugins/proximityWake';
import type {Association,BridgeSnapshot,ProtocolSession} from '../src/bluetooth/types';
import {canAct,isTrustedStop,ProximityDetector,readProximity,signalReading} from '../src/bluetooth/plugins/proximityPolicy';
import {lockSpeedAllowed,safeStationary,withinLockSpeed} from '../src/bluetooth/plugins/m365ControlPolicy';
import {readPreferences,belowWheelLimit} from '../src/bluetooth/plugins/shfwPreferences';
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
  assert(lockSpeedAllowed(snapshot(t),t+15000));
  assert(!lockSpeedAllowed(snapshot(t),t+15001));
  assert(!lockSpeedAllowed(snapshot(t,-90,false,.01),t+3001));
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

test('a late or missing iOS RSSI result cannot wedge the controller queue',async()=>{
  let cancelled=0;
  let finish!:(n:number)=>void;
  const reading=boundedSignal(()=>new Promise(resolve=>{finish=resolve;}),()=>cancelled++,5);
  assert.equal(await reading,null);
  finish(-40);
  assert.equal(cancelled,1);
  assert.equal(await boundedSignal(async()=>{throw new Error('dropped');},()=>cancelled++),null);
  assert.equal(await boundedSignal(async()=>-56,()=>cancelled++),-56);
  assert.equal(cancelled,1);
});

test('location relaunch and UI adoption share a single opted-in reconnect lease',async()=>{
  const saved={pluginId:'xiaomi-m365-v1',identity:{serial:'only-this-vehicle'}} as Association;
  let acquired=0,released=0,background=false,settings=readProximity(null),id:string|undefined;
  const wake=createProximityWake({
    async ensureInitialized(){},association:()=>saved,autoReconnect:true,getSnapshot:()=>({...snapshot(t),vehicleId:id}),
    acquire(vehicleId){assert.equal(vehicleId,'one');acquired++;return ()=>{released++;};},
  },{
    background:()=>background,vehicle:async()=>'one',
    preferences:async serial=>{assert.equal(serial,saved.identity.serial);return settings;},report:()=>{},
  });
  await wake.resume();
  background=true;
  await wake.resume();
  settings={...settings,lockFar:true};id='two';await wake.resume();
  assert.equal(acquired,0);
  id='one';
  await Promise.all([wake.resume(),wake.resume()]);await wake.resume();
  assert.equal(acquired,1);
  wake.adopt();wake.adopt();await wake.resume();
  assert.deepEqual([acquired,released],[1,1]);
});

test('locked keychain, disabled auto reconnect, and UI taking over during cold load never connect twice',async()=>{
  let fail=true,owned=false,acquired=0;
  const events:string[]=[];
  const bridge={async ensureInitialized(){if(fail)throw new Error('locked');},
    association:()=>({pluginId:'xiaomi-m365-v1',identity:{serial:'one'}} as Association),
    getSnapshot:()=>snapshot(t),autoReconnect:false,
    acquire(){acquired++;return ()=>{};},
  };
  const wake=createProximityWake(bridge,{
    background:()=>!owned,vehicle:async()=>'one',
    preferences:async()=>{owned=true;return {...readProximity(null),unlockNear:true};},
    report:event=>events.push(event),
  });
  await wake.resume();assert.deepEqual(events,[]);
  bridge.autoReconnect=true;await wake.resume();
  assert.deepEqual(events,['background-storage-unavailable']);
  fail=false;await wake.resume();assert.equal(acquired,0);
});

test('background signal changes can lock and unlock without a mounted UI, and reset on ride start or opt-out',async()=>{
  const real=Date.now;
  let time=t;
  Date.now=()=>time;
  try{
    let s=snapshot(time,-62),riding=false;
    const commands:boolean[]=[],modes:boolean[]=[],events:string[]=[];
    const session={identity:{serial:'one',model:'test'},close:async()=>{},capabilities:s.capabilities!,
      setProximityMonitoring:(on:boolean)=>modes.push(on)} satisfies ProtocolSession;
    let update=()=>{},ride=()=>{},change=()=>{};
    let state={ready:true,saving:false,value:{...readProximity(null),unlockNear:true,lockFar:true}};
    const stop=installProximityMonitor({
      getSnapshot:()=>s,subscribe:fn=>{update=fn;return ()=>{};},
      verifiedM365:()=>s.state==='connected'?session:undefined,
      setLocked:async(_,locked,valid)=>{if(valid?.())commands.push(locked);},
    },{
      store:()=>({get:()=>state,load:async()=>{},subscribe:fn=>{change=fn;return ()=>{};}}),
      riding:()=>riding,onRideChange:fn=>{ride=fn;return ()=>{};},position:()=>undefined,
      failed:()=>assert.fail('write failed'),places:async()=>[],report:event=>events.push(event),
    });
    function emit(signal:number,locked=false){time+=1250;s=snapshot(time,signal,locked);update();}
    emit(-93);emit(-94);emit(-94);
    await new Promise<void>(resolve=>setImmediate(resolve));
    assert.deepEqual(commands,[true]);
    emit(-79,true);emit(-38,true);emit(-35,true);emit(-36,true);
    await new Promise<void>(resolve=>setImmediate(resolve));
    assert.deepEqual(commands,[true,false]);
    riding=true;ride();emit(-94);emit(-94);emit(-95);
    riding=false;ride();emit(-95);emit(-96);emit(-94);
    state={...state,saving:true};change();emit(-64);emit(-95);emit(-95);emit(-95);
    state={...state,saving:false};change();emit(-65);emit(-95);emit(-95);
    s={...s,state:'disconnected'};update();emit(-95);emit(-95);emit(-95);
    stop();
    assert.deepEqual(commands,[true,false]);
    assert.deepEqual(modes,[true,false,true,false,true,false,true,false]);
    assert(events.includes('fresh-signal')&&events.includes('lock-confirmed')&&events.includes('unlock-confirmed'));
  }finally{Date.now=real;}
});

test('a queued lock is discarded if a whole ride starts and ends while the command waits',async()=>{
  const real=Date.now;
  let time=t;
  Date.now=()=>time;
  try{
    let s=snapshot(time,-62),riding=false;
    const session={identity:{serial:'one',model:'test'},close:async()=>{},capabilities:s.capabilities!,
      setProximityMonitoring:()=>{}} satisfies ProtocolSession;
    let update=()=>{},ride=()=>{},complete=()=>{};
    const state={ready:true,saving:false,value:{...readProximity(null),lockFar:true}};
    const queue=new Promise<void>(resolve=>{complete=resolve;});
    let validBefore=false,validAfter=false;
    const stop=installProximityMonitor({
      getSnapshot:()=>s,subscribe:fn=>{update=fn;return ()=>{};},
      verifiedM365:()=>session,
      setLocked:async(_,locked,valid)=>{
        validBefore=locked&&!!valid?.();
        await queue;
        validAfter=!!valid?.();
        if(!validAfter)throw new Error('Canceled');
      },
    },{
      store:()=>({get:()=>state,load:async()=>{},subscribe:()=>()=>{}}),
      riding:()=>riding,onRideChange:fn=>{ride=fn;return ()=>{};},position:()=>undefined,
      failed:()=>assert.fail('an intentionally canceled command should not raise an alert'),
      places:async()=>[],report:()=>{},
    });
    for(const level of [-90,-93,-94]){time+=1200;s=snapshot(time,level);update();}
    assert(validBefore);
    riding=true;ride();riding=false;ride();
    complete();
    await new Promise<void>(resolve=>setImmediate(resolve));
    assert(!validAfter);
    stop();
  }finally{Date.now=real;}
});

test('a lost link warns only after an unconfirmed departure outside trusted places',async ctx=>{
  let now=t;
  ctx.mock.method(Date,'now',()=>now);
  const {installProximityMonitor}=await import('../src/bluetooth/plugins/proximityMonitor');
  async function run(trusted:boolean,confirmed:boolean,signal:number[],walking=false){
    let s=snapshot(now,-59),update=()=>{},loss=()=>{},warned=0;
    const commands:boolean[]=[];
    const session={identity:{serial:'one',model:'test'},close:async()=>{},capabilities:s.capabilities!,
      setProximityMonitoring:()=>{}} satisfies ProtocolSession;
    const state={saving:false,ready:true,value:{lockFar:true,unlockNear:false,
      trusted:trusted?[{placeId:'home',radius:50,proximity:true}]:[]}};
    const stop=installProximityMonitor({
      getSnapshot:()=>s,subscribe:fn=>{update=fn;return ()=>{};},
      onUnexpectedLoss:fn=>{loss=fn;return ()=>{};},
      verifiedM365:()=>session,
      setLocked:async(_,locked,valid)=>{if(valid?.())commands.push(locked);},
    },{
      store:()=>({get:()=>state,load:async()=>{},subscribe:()=>()=>{}}),walking:()=>walking,
      riding:()=>false,onRideChange:()=>()=>{},position:()=>({coordinate:[12,42],accuracy:4,timestamp:now}),
      failed:()=>assert.fail('unexpected failure'),
      places:async()=>[{id:'home',name:'Home',address:'',coordinate:[12,42]}],
      report:()=>{},lostUnlocked:()=>warned++,
    });
    for(const level of signal){now+=1250;s=snapshot(now,level,false,1/3.6);update();}
    if(confirmed){now+=400;s=snapshot(now,-80,true);update();}
    loss();loss();
    await new Promise<void>(resolve=>setImmediate(resolve));stop();
    return {warned,commands};
  }
  assert.deepEqual(await run(false,false,[-65,-72]),{warned:1,commands:[]});
  // Losing the connection after the write but before read-back is still unconfirmed.
  assert.deepEqual(await run(false,false,[-65,-72],true),{warned:1,commands:[true]});
  assert.deepEqual(await run(false,true,[-65,-72],true),{warned:0,commands:[true]});
  assert.deepEqual(await run(true,false,[-65,-72],true),{warned:0,commands:[]});
  assert.deepEqual(await run(false,true,[-65,-72]),{warned:0,commands:[]});
  assert.deepEqual(await run(false,false,[-55,-57]),{warned:0,commands:[]});
});


test('departure burst follows the parked window, reacts to steps without another poll, and stops on lock',async ctx=>{
  let time=t;
  ctx.mock.method(Date,'now',()=>time);
  const bursts:boolean[]=[],writes:boolean[]=[];
  let update=()=>{},steps=(now:number)=>{};
  const entry={ready:true,saving:false,value:{...readProximity(null),lockFar:true,steps:true}};
  let state=snapshot(t,-54,false,3);
  const session:ProtocolSession={identity:{serial:'one',model:'test'},close:async()=>{},capabilities:state.capabilities!,
    setProximityMonitoring:()=>{},setDepartureSampling:active=>bursts.push(active)};
  const stop=installProximityMonitor({
    getSnapshot:()=>state,subscribe:fn=>{update=fn;return ()=>{};},verifiedM365:()=>session,
    setLocked:async(_,locked,valid)=>{if(valid?.())writes.push(locked);},
  },{
    store:()=>({get:()=>entry,load:async()=>{},subscribe:()=>()=>{}}),
    riding:()=>false,onRideChange:()=>()=>{},position:()=>undefined,
    steps:fn=>{steps=fn;return {sample:()=>{},stop:()=>{}};},
    failed:()=>assert.fail('write failed'),places:async()=>[],report:()=>{},
  });
  assert.deepEqual(bursts,[]);
  for(const signal of [-54,-60,-67]){
    time+=500;state=snapshot(time,signal,false,1/3.6);update();
  }
  assert.deepEqual(bursts,[true]);
  assert.deepEqual(writes,[]);
  time+=120;steps(time);
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.deepEqual(writes,[true]);
  state=snapshot(time,-67,true);update();
  assert.deepEqual(bursts,[true,false]);
  stop();steps(time);await Promise.resolve();
  assert.deepEqual(writes,[true]);
});

test('Airlock reads independent device-local levels and rejects malformed sensitivity values',()=>{
  const read=(lockSensitivity:unknown,unlockSensitivity:unknown)=>readProximity(JSON.stringify({
    lockFar:true,unlockNear:true,trusted:[],lockSensitivity,unlockSensitivity,
  }));
  const base=new ProximityDetector();
  assert.deepEqual(base.limits,{far:-88,near:-55,earlyFar:-66,steepFar:-77});
  for(const unsafe of [0,6,-2,3.8,'5',null,[],{}]){
    const prefs=read(unsafe,unsafe);
    assert.deepEqual(new ProximityDetector(prefs).limits,base.limits);
  }
  const picked=read(5,1);
  assert.equal(picked.lockSensitivity,5);
  assert.equal(picked.unlockSensitivity,1);
  assert.deepEqual(readProximity(JSON.stringify(picked)),picked);
  assert.deepEqual(new ProximityDetector(picked).limits,{far:-80,near:-51,earlyFar:-62,steepFar:-73});
});

test('each of 25 Airlock combinations requires distinct samples, a transition, current vehicle evidence and a recent low speed',()=>{
  for(const lockSensitivity of [1,2,3,4,5] as const)for(const unlockSensitivity of [1,2,3,4,5] as const){
    const detector=new ProximityDetector({lockSensitivity,unlockSensitivity});
    const {near,far,earlyFar,steepFar}=detector.limits;
    assert.equal(far,[-96,-92,-88,-84,-80][lockSensitivity-1]);
    assert.equal(near,[-51,-53,-55,-57,-59][unlockSensitivity-1]);
    assert.ok(far<steepFar&&steepFar<earlyFar&&earlyFar<near&&near-far>=20);
    const sequence=(values:number[],locked:boolean,speed=0,walking=false)=>{
      detector.reset();
      return values.map((db,i)=>{
        const now=t+i*1200;
        return detector.observe(snapshot(now,db,locked,speed),'one',now,walking);
      });
    };
    assert.deepEqual(sequence([-53,far,far,far],false),[undefined,undefined,undefined,'lock']);
    assert.ok(sequence([-53,far+1,far+1,far+1],false).every(v=>!v));
    assert.deepEqual(sequence([-90,near,near,near],true),[undefined,undefined,undefined,'unlock']);
    assert.ok(sequence([-90,near-1,near-1,near-1],true).every(v=>!v));
    assert.ok(sequence([-53,far,far,far],false,4).every(v=>!v));
    assert.ok(sequence([-90,near,near,near],true,4).every(v=>!v));
    assert.ok(sequence([near,near,near,near],true).every(v=>!v));
    assert.ok(sequence([far,far,far,far],false).every(v=>!v));
    const decline=[earlyFar+12,earlyFar+6,earlyFar];
    assert.equal(sequence(decline,false,0,true)[2],'lock');
    assert.ok(sequence(decline,false).every(v=>!v));
    assert.ok(sequence(decline.map(x=>x+1),false,0,true).every(v=>!v));
    assert.equal(sequence([steepFar+22,steepFar+12,steepFar],false)[2],'lock');
    assert.equal(canAct(snapshot(t,far),'one','lock',t+5001,false,detector.limits),false);
    assert.equal(canAct(snapshot(t,near,true),'other','unlock',t,false,detector.limits),false);
  }
});

test('background monitor honors the two saved thresholds and invalidates a queued command when a slider changes',async ctx=>{
  let at=t,update=()=>{},change=()=>{};
  ctx.mock.method(Date,'now',()=>at);
  let current=snapshot(at,-55);
  const session:ProtocolSession={identity:{serial:'one',model:'test'},close:async()=>{},
    capabilities:current.capabilities!,setProximityMonitoring:()=>{}};
  let state={ready:true,saving:false,value:readProximity('{"trusted":[],"lockFar":true,"unlockNear":true,"lockSensitivity":5,"unlockSensitivity":5}')};
  const held:{locked:boolean;valid:()=>boolean;finish:()=>void}[]=[];
  const stop=installProximityMonitor({
    subscribe:fn=>{update=fn;return ()=>{};},getSnapshot:()=>current,verifiedM365:()=>session,
    setLocked:async(_,locked,valid)=>new Promise<void>(resolve=>{
      held.push({locked,valid:valid!,finish:resolve});
    }),
  },{
    background:()=>true,riding:()=>false,onRideChange:()=>()=>{},
    store:()=>({get:()=>state,load:async()=>{},subscribe:fn=>{change=fn;return ()=>{};}}),
    position:()=>undefined,places:async()=>[],report:()=>{},failed:()=>assert.fail('write failed'),
  });
  const emit=(db:number,locked=false)=>{at+=1300;current=snapshot(at,db,locked);update();};
  emit(-80);emit(-80);emit(-80);
  assert.equal(held[0].locked,true);
  assert.equal(held[0].valid(),true);
  state={...state,value:{...state.value,lockSensitivity:1}};
  change();
  assert.equal(held[0].valid(),false);
  held[0].finish();
  await new Promise<void>(resolve=>setImmediate(resolve));
  emit(-55);emit(-80);emit(-80);emit(-80);
  assert.equal(held.length,1);
  emit(-87,true);emit(-59,true);emit(-59,true);emit(-59,true);
  assert.equal(held[1].locked,false);
  assert.equal(held[1].valid(),true);
  held[1].finish();
  stop();
});

test('on a shared signal trace higher sensitivity acts no later without changing the opposite direction',()=>{
  const levels=[1,2,3,4,5] as const;
  const leaving=[-48,-56,-62,-68,-74,-80,-86,-92,-97,-100,-103,-104];
  const arriving=[-92,-80,-68,-61,-59,-57,-55,-53,-51,-50,-49,-48];
  const first=(d:ProximityDetector,db:number[],locked:boolean,speed=0,steps=!locked)=>{
    d.reset();
    return db.findIndex((value,i)=>{
      const now=t+i*(locked?1200:500);
      return d.observe(snapshot(now,value,locked,speed),'one',now,steps)===(locked?'unlock':'lock');
    });
  };
  const expected=levels.map(level=>{
    const d=new ProximityDetector({lockSensitivity:level,unlockSensitivity:level});
    return [first(d,leaving,false),first(d,arriving,true)];
  });
  for(const column of [0,1]){
    const indices=expected.map(pair=>pair[column]);
    assert.ok(indices.every((index,i)=>index>=2&&(!i||index<=indices[i-1])));
    assert.ok(indices[4]<indices[0]);
  }
  for(const lockSensitivity of levels)for(const unlockSensitivity of levels){
    const d=new ProximityDetector({lockSensitivity,unlockSensitivity});
    assert.equal(first(d,leaving,false),expected[lockSensitivity-1][0]);
    assert.equal(first(d,arriving,true),expected[unlockSensitivity-1][1]);
    assert.equal(first(d,[-50,-50,-76,-50,-50],false),-1);
    assert.equal(first(d,[-50,-52,-76,-52,-53],false,0,false),-1);
    for(const speed of [0.56,1,7,NaN]){
      assert.equal(first(d,leaving,false,speed),-1);
      assert.equal(first(d,arriving,true,speed),-1);
    }
  }
});

test('foreground unlock requires fresh close samples after opening and does not interfere with locking',()=>{
 const detector=new ProximityDetector();
 let now=t;
 function next(db:number,locked:boolean,foreground:boolean){
   now+=1300;
   const s=snapshot(now,db,locked);s.connectedAt=t-20000;
   return detector.observe(s,'one',now,false,foreground);
 }
 for(const db of [-78,-42,-42,-42,-42])assert.equal(next(db,true,false),undefined);
 assert.deepEqual([-42,-42,-42].map(db=>next(db,true,true)),[undefined,undefined,'unlock']);
 assert.deepEqual([-45,-95,-95,-95].map(db=>next(db,false,false)),[undefined,undefined,undefined,'lock']);
});

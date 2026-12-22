// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {installProximityMonitor} from '../src/bluetooth/plugins/proximityMonitor';
import {proximityRadio} from '../src/bluetooth/plugins/proximityRadio';
import type {BridgeSnapshot,ProtocolSession} from '../src/bluetooth/types';

test('background and regular calls share one bounded radio cadence and discard superseded callbacks',async ctx=>{
  let at=50000;
  ctx.mock.method(Date,'now',()=>at);
  let count=0,reply!:(value:number)=>void;
  const accepted:number[]=[];
  const radio=proximityRadio(()=>new Promise(resolve=>{count++;reply=resolve;}),db=>accepted.push(db));
  await radio.poll();assert.equal(count,0);
  radio.monitor(true);
  const a=radio.poll();
  await radio.poll();assert.equal(count,1);
  reply(-55);await a;
  at+=500;await radio.poll();assert.equal(count,1);
  radio.departure(true);
  const b=radio.poll();
  reply(-65);await b;
  at+=449;await radio.poll();assert.equal(count,2);
  at++;
  const c=radio.poll();
  radio.monitor(false);radio.monitor(true);
  reply(-76);await c;
  const d=radio.poll();
  at+=3100;reply(-78);await d;
  const e=radio.poll();radio.close();reply(-85);await e;
  assert.deepEqual(accepted,[-55,-65]);
  assert.equal(count,5);
});

test('a short burst automatically returns to ordinary signal sampling',async ctx=>{
  let at=50000,count=0;
  ctx.mock.method(Date,'now',()=>at);
  const radio=proximityRadio(async()=>-59,()=>count++);
  radio.monitor(true);radio.departure(true);
  await radio.poll();
  at+=7700;await radio.poll();
  at+=480;await radio.poll();
  assert.equal(count,2);
  at+=720;await radio.poll();
  assert.equal(count,3);
  radio.close();
});

test('an iOS wake refreshes stale controller evidence and can finish a parking check without the UI or a scheduled poll',async ctx=>{
  let at=50000,riding=false,connected=true;
  ctx.mock.method(Date,'now',()=>at);
  let notify=()=>{},wake:(reason:'background'|'location'|'restore'|'active')=>void=()=>{};
  let delivered=0,opened=0,closed=0,probes=0,locks=0;
  const entry={ready:true,saving:false,value:{lockFar:true,unlockNear:true,trusted:[]}};
  const sample=(time:number,signal:number):BridgeSnapshot=>({
    state:'connected',message:'',connectedAt:10000,pluginId:'xiaomi-m365-v1',vehicleId:'one',
    capabilities:{fields:['speed','signal'],commands:['lock','unlock'],authentication:'test',limitations:[]},
    fields:{speed:{source:'vehicle',unit:'m/s',timestamp:time,value:0},
      signal:{source:'vehicle',unit:'dBm',timestamp:time,value:signal}},
    extensions:{locked:{source:'vehicle',unit:'boolean',timestamp:time,value:false}},
  });
  let state=sample(15000,-54);
  const readings=[-54,-62,-71];
  const session:ProtocolSession={
    identity:{serial:'one',model:'test'},close:async()=>{},capabilities:state.capabilities!,
    setProximityMonitoring:()=>{},
    async requestProximitySample(){
      state.fields.signal={source:'vehicle',unit:'dBm',timestamp:at,value:readings[delivered++]};
      notify();
    },
    async refreshTelemetry(){
      probes++;
      state=sample(at,Number(state.fields.signal?.value));notify();
    },
  };
  const dispose=installProximityMonitor({
    subscribe:fn=>{notify=fn;return ()=>{};},getSnapshot:()=>state,
    verifiedM365:()=>connected?session:undefined,
    setLocked:async(_,locked,valid)=>{if(locked&&valid?.())locks++;},
  },{
    riding:()=>riding,onRideChange:()=>()=>{},
    store:()=>({get:()=>entry,load:async()=>{},subscribe:()=>()=>{}}),
    onWake:fn=>{wake=fn;return ()=>{};},
    beginWindow(){opened++;return ()=>{closed++;};},
    walking:()=>true,position:()=>undefined,places:async()=>[],report:()=>{},
    failed:()=>assert.fail('write failed'),
  });
  wake('restore');await Promise.resolve();
  assert.equal(probes,1);
  at+=600;wake('background');
  at+=600;wake('location');
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(locks,1);
  assert.equal(opened,1);
  assert.equal(closed,1);
  riding=true;wake('background');riding=false;
  connected=false;wake('restore');
  dispose();wake('location');
  assert.equal(delivered,3);
});

test('an authenticated cold reconnect and the first BLE event after suspension sample even when timers are paused',async ctx=>{
  let now=70000,riding=false;
  ctx.mock.method(Date,'now',()=>now);
  let update=()=>{},change=()=>{};
  const entry={ready:false,saving:false,value:{lockFar:true,unlockNear:false,trusted:[]}};
  const reads:string[]=[];
  const radio=(id:string):ProtocolSession=>({
    identity:{serial:'one',model:'test'},close:async()=>{},
    capabilities:{fields:['speed','signal'],commands:['lock'],authentication:'test',limitations:[]},
    setProximityMonitoring:()=>{},
    async requestProximitySample(){reads.push(id);},
  });
  let session:ProtocolSession|undefined=radio('first');
  const state:BridgeSnapshot={
    state:'connected',message:'',connectedAt:60000,vehicleId:'one',pluginId:'xiaomi-m365-v1',
    fields:{},extensions:{},capabilities:session.capabilities,
  };
  const dispose=installProximityMonitor({
    subscribe:fn=>{update=fn;return ()=>{};},getSnapshot:()=>state,
    verifiedM365:()=>session,setLocked:async()=>assert.fail('no controller evidence'),
  },{
    background:()=>true,riding:()=>riding,onRideChange:()=>()=>{},
    store:()=>({get:()=>entry,load:async()=>{},subscribe:fn=>{change=fn;return ()=>{};}}),
    position:()=>undefined,places:async()=>[],report:()=>{},failed:()=>assert.fail('unexpected failure'),
  });
  assert.deepEqual(reads,[]);
  entry.ready=true;change();
  update();update();
  now+=20000;update();update();
  session=undefined;update();
  now+=500;session=radio('second');update();
  riding=true;now+=20000;update();
  assert.deepEqual(reads,['first','first','second']);
  dispose();
});

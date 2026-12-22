import {RideProfileStart,profileAction} from '../src/bluetooth/plugins/rideProfiles';
import {readPreferences} from '../src/bluetooth/plugins/shfwPreferences';
import {extendedRange} from '../src/bluetooth/plugins/stationaryLimits';
// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPro2Controls,Pro2Transport} from '../src/bluetooth/plugins/pro2Controls';
import {isPro2,MODES,PROFILES,SHFW,validDiameter} from '../src/bluetooth/plugins/pro2ShfwLayout';

function fixture(){
 const bank=new Uint16Array(256);
 bank[0]=0xfaaf;bank.set([3,12,4],238);bank[178]=2;bank[249]=85;
 for(const offset of [17,76,135])bank.set([0x531e,0x3314,0xe90a],offset);
 for(const offset of [22,81,140])bank[offset]=0x1031;
 const env={serial:'TEST0000000000',charging:false,speed:0,connected:true,ackTimeout:false,ignoreWrites:false,malformed:false};
 const log:{address:number;word:number}[]=[],published:number[]=[],waits:number[]=[];
 const journal={value:null as string|null};
 const io:Pro2Transport={
  serial:env.serial,storage:{
   async get(){return journal.value;},
   async set(_id,v){journal.value=v;},
   async remove(){journal.value=null;},
  },
  connected:()=>env.connected,
  serialize:run=>run(),
  async readOrdinary(target,reg,count){
   if(reg===16){assert.equal(target,32);return new TextEncoder().encode(env.serial);}
   if(reg===48){assert.equal(target,34);return Uint8Array.of(env.charging?64:0,0);}
   assert.equal(reg,180);assert.equal(count,16);const data=new Uint8Array(count);
   data[0]=93;new DataView(data.buffer).setInt16(2,env.speed*3600,true);return data;
  },
  async request(body,matches){
   const address=body[2],len=body[3];
   assert.deepEqual([...body],[32,49,address,len,0]);
   const reply=new Uint8Array(3+len);reply.set([35,49,address]);
   for(let i=0;i<len/2;i++)new DataView(reply.buffer).setUint16(3+i*2,bank[address+i],true);
   assert.equal(matches(reply),true);assert.equal(matches(reply.subarray(0,-1)),false);
   if(env.malformed)reply[1]=50;
   return reply;
  },
  async send(body){
   assert.deepEqual([...body.slice(0,2)],[32,50]);assert.equal(body.length,5);
   const address=body[2],word=body[3]+body[4]*256;
   log.push({address,word});if(!env.ignoreWrites)bank[address]=word;
   if(env.ackTimeout)throw new Error('Uncertain transport result');
  },
  profileUpdated:profile=>published.push(profile),
  async wait(ms){waits.push(ms);},
 };
 return {bank,env,log,waits,io,journal,published,controller:createPro2Controls(io)};
}

test('SHFW detects model identifiers conservatively and reads all nine caps',async()=>{
 const device={id:'mock',name:'Pro 2',services:[],rssi:null};
 assert.equal(isPro2(device,'unknown'),false);
 assert.equal(isPro2(device,'26354/SYNTHETIC'),true);
 assert.equal(isPro2({...device,manufacturerData:Uint8Array.of(78,66,40)},'other'),true);
 assert.equal(isPro2({...device,manufacturerData:Uint8Array.of(78,67,0,40)},'other'),true);
 assert.equal(isPro2({...device,manufacturerData:Uint8Array.of(78,66,41)},'26354/SYNTHETIC'),false);
 const f=fixture();await f.controller.refresh();
 assert.equal(f.controller.getSnapshot().active,2);
 assert.equal(f.controller.getSnapshot().diameter,8.5);
 assert.deepEqual(f.controller.getSnapshot().limits,Array(3).fill({Sport:30,Drive:20,Eco:10}));
 assert.equal(f.log.length,0);
 for(const profile of PROFILES)for(const mode of MODES){
  const n=MODES.indexOf(mode);
  const old=[30,20,10][n],next=old-1;
  const address=[17,76,135][profile-1]+n;
  const before=f.bank[address];
  await f.controller.setLimit(profile,mode,old,next);
  assert.deepEqual(f.log.at(-1),{address,word:before-1});
  await f.controller.setLimit(profile,mode,next,old);
  assert.equal(f.bank[address],before);
 }
 assert.equal(f.bank[178],2);
});
test('SHFW never relies on an acknowledgement or retries an ambiguous write',async()=>{
 const f=fixture();const c=f.controller;await c.refresh();f.env.ackTimeout=true;
 await c.selectProfile(3);assert.equal(f.bank[178],3);assert.equal(f.published.at(-1),3);
 await c.selectProfile(3);assert.equal(f.log.length,1);
 f.env.ignoreWrites=true;
 await assert.rejects(c.setDiameter(8.5,9),/unconfirmed/);
 assert.equal(f.log.length,2);assert.equal(c.getSnapshot().status,'unavailable');
 await assert.rejects(c.setDiameter(8.5,10));assert.equal(f.log.length,2);
 f.env.ignoreWrites=false;await c.refresh();await c.setDiameter(8.5,9.3);
 assert.deepEqual(f.log.at(-1),{address:249,word:93});
 assert.equal(c.getSnapshot().diameter,9.3);
});
test('caps refuse motion, all settings reject mismatches, charging and unsupported changes',async()=>{
 for(const bad of ['serial','speed','charge','signature','version','invalid','wrongProfile','disconnected','changed','corrupt','wrongWheel','outOfRange']){
  const f=fixture();await f.controller.refresh();const c=f.controller;
  if(bad==='serial')f.env.serial='DIFFERENT00000';
  if(bad==='speed')f.env.speed=1;
  if(bad==='charge')f.env.charging=true;
  if(bad==='signature')f.bank[0]=0;
  if(bad==='version')f.bank[240]=5;
  if(bad==='wrongProfile')f.bank[178]=1;
  if(bad==='disconnected')f.env.connected=false;
  if(bad==='changed')f.bank[76]=0x0013;
  if(bad==='corrupt')f.env.malformed=true;
  if(bad==='wrongWheel')f.bank[249]=94;
  const request=bad==='changed'||bad==='invalid'||bad==='speed'?c.setLimit(2,'Sport',30,bad==='invalid'?0:29):
   bad==='wrongWheel'||bad==='outOfRange'?c.setDiameter(8.5,bad==='wrongWheel'?9:20.1):c.selectProfile(3);
  await assert.rejects(request,bad);assert.equal(f.log.length,0,bad);
 }
 for(const v of [4.9,10.05,20.1,NaN,Infinity])assert(!validDiameter(v));
 for(const v of [5,8.5,20])assert(validDiameter(v));
});
test('lights use the active profile and release the same bit after the dwell even across a hardware switch',async()=>{
 for(const profile of PROFILES){
  const f=fixture(),address=[22,81,140][profile-1];f.bank[178]=profile;
  f.io.wait=async ms=>{f.waits.push(ms);if(ms>900)f.bank[178]=profile===1?2:1;};
  await f.controller.refresh();
  await f.controller.lights();
  assert(f.waits.some(ms=>ms>900&&ms<=1500));
  assert.deepEqual(f.log,[{address,word:0x1035},{address,word:0x1031}]);
  assert.equal(f.journal.value,null);assert.equal(f.controller.getSnapshot().lightResult,'released');
 }
 const f=fixture();f.bank[81]|=4;
 await f.controller.refresh();await f.controller.lights();
 assert.equal(f.controller.getSnapshot().lightResult,'preserved');assert.equal(f.log.length,0);
 f.bank[81]&=~4;await assert.rejects(f.controller.lights(()=>false));assert.equal(f.log.length,0);assert.equal(f.journal.value,null);
});
test('a disconnect after the light write leaves a journal for a confirmed recovery',async()=>{
 const f=fixture();f.io.wait=async ms=>{if(ms>900)f.env.connected=false;};
 await f.controller.refresh();await assert.rejects(f.controller.lights());
 assert(f.journal.value);assert.equal(f.log.length,1);
 f.env.connected=true;const next=createPro2Controls(f.io);await next.refresh();
 assert.equal(f.bank[81],0x1031);assert.equal(f.journal.value,null);assert.equal(next.getSnapshot().recovery,false);
});
test('old, corrupt and conflicting light recovery records never cause a blind automatic change',async()=>{
 const f=fixture();
 for(const entry of ['{}','invalid',JSON.stringify({profile:2,before:4,at:1})]){
  f.journal.value=entry;await assert.rejects(f.controller.refresh());assert.equal(f.log.length,0);
 }
 f.journal.value=JSON.stringify({profile:2,before:0x1031,at:Date.now()-11*60000});
 f.bank[SHFW.lights(2)]=0x2035;
 await assert.rejects(f.controller.refresh());await assert.rejects(f.controller.selectProfile(1));assert.equal(f.log.length,0);
 await f.controller.restore();assert.deepEqual(f.log,[{address:81,word:0x2031}]);assert.equal(f.journal.value,null);
});
test('concurrent commands never overlap and a failed journal prevents sending a light pulse',async()=>{
 const f=fixture();await f.controller.refresh();const first=f.controller.selectProfile(3);
 await assert.rejects(f.controller.lights(),/current scooter command/);await first;
 f.io.storage.set=async()=>{throw new Error('full');};
 await assert.rejects(f.controller.lights());assert.equal(f.log.length,1);
});
test('profile switching works while riding, wheel size observes its own adjustable guard',async()=>{
 const {controller:c,env,log}=fixture();await c.refresh();env.speed=6;
 await c.selectProfile(1);assert.deepEqual(log,[{address:178,word:1}]);
 await assert.rejects(c.setDiameter(8.5,9),/Slow down/);
 env.speed=2/3.6;
 await assert.rejects(c.setDiameter(8.5,9),/Slow down/);
 await c.setDiameter(8.5,9,3);
 for(const limit of [-1,0,2,2.1,11,NaN])await assert.rejects(c.setDiameter(9,8.5,limit));
 env.speed=10/3.6;await assert.rejects(c.setDiameter(9,8.5,10));
 env.speed=9/3.6;await assert.rejects(c.setDiameter(9,8.5,10));
 extendedRange.set(true);
 try{await c.setDiameter(9,8.5,10);}finally{extendedRange.set(false);}
 env.speed=0;await c.setDiameter(8.5,9,0);
 assert.equal(log.length,4);
});

test('speed edits use the selected threshold on a new direct controller read while lights and profiles still work in motion',async()=>{
 const {controller,env,log}=fixture();await controller.refresh();
 env.speed=1/3.6;
 await assert.rejects(controller.setLimit(2,'Sport',30,29,0));
 await controller.setLimit(2,'Sport',30,29,1);
 assert.equal(log.at(-1)?.address,76);
 env.speed=3;await assert.rejects(controller.setLimit(2,'Sport',29,30,5),/Stop and unplug/);
 await controller.selectProfile(1);
 await controller.lights();
 assert.equal(controller.getSnapshot().active,1);
 assert.equal(controller.getSnapshot().lightResult,'released');
});

test('ending a ride during profile verification cancels the write on the controller queue',async()=>{
  const f=fixture();await f.controller.refresh();
  let permitted=true;
  const switchOnce=f.controller.selectProfile(3,()=>permitted);
  permitted=false;
  await switchOnce;
  assert.equal(f.log.length,0);
  await f.controller.selectProfile(3,()=>true);
  assert.equal(f.log.length,1);
});

test('all profile pairs and active slots select only the default at start, then offer the correct shortcut',async()=>{
 for(const primaryProfile of PROFILES)for(const alternateProfile of PROFILES){
  if(primaryProfile===alternateProfile)continue;
  const settings=readPreferences(JSON.stringify({autoProfile:true,primaryProfile,alternateProfile}));
  for(const slot of PROFILES){
   const f=fixture(),connectedAt=Date.now();
   f.env.speed=4;
   f.bank[SHFW.active]=slot;
   const start=new RideProfileStart(connectedAt);
   const target=()=>profileAction('v',connectedAt,settings,f.controller.getSnapshot(),Date.now())?.profile;
   await f.controller.refresh();
   assert.equal(target(),slot===primaryProfile?alternateProfile:primaryProfile);
   const intended=start.take(settings,f.controller.getSnapshot(),false,Date.now());
   if(intended)await f.controller.selectProfile(intended);
   assert.equal(start.pending(Date.now()),false);
   assert.equal(f.bank[SHFW.active],primaryProfile);
   assert.equal(f.log.length,slot===primaryProfile?0:1);
   assert.equal(target(),alternateProfile);
   await f.controller.selectProfile(alternateProfile);
   assert.equal(target(),primaryProfile);
   assert.equal(start.take(settings,f.controller.getSnapshot(),false,Date.now()),undefined);
   const third=PROFILES.find(p=>p!==primaryProfile&&p!==alternateProfile)!;
   await f.controller.selectProfile(third);
   assert.equal(target(),primaryProfile);
   assert.equal(start.take(settings,f.controller.getSnapshot(),false,Date.now()),undefined);
   assert.equal(f.bank[SHFW.active],third);
  }
 }
});

test('a late profile acknowledgement is confirmed once by strict readback',async()=>{
 const f=fixture(),io=f.io,read=io.request;
 await f.controller.refresh();
 let reads=0;
 io.request=async(body,matches)=>{
  if(body[2]===SHFW.active&&f.log.length){
   reads++;
   if(reads!==3)throw new Error('dropped notification');
  }
  return read(body,matches);
 };
 await f.controller.selectProfile(3);
 assert.equal(reads,3);
 assert.equal(f.controller.getSnapshot().active,3);
 assert.equal(f.controller.getSnapshot().error,undefined);
 assert.equal(f.log.length,1);
});

test('ambiguous switch keeps last confirmed controls visible until passive polling reconciles the actual scooter',async ctx=>{
 ctx.mock.timers.enable({apis:['Date'],now:500000});
 const f=fixture(),c=f.controller,read=f.io.request;
 c.start();
 await new Promise(resolve=>setImmediate(resolve));
 const layout=c.getSnapshot();
 assert.equal(layout.verifiedLayout,true);
 f.io.request=async(body,match)=>{
  if(f.log.length&&body[2]===SHFW.active)throw Error('interrupted');
  return read(body,match);
 };
 await assert.rejects(c.selectProfile(1),/unconfirmed/);
 assert.equal(f.bank[178],1);
 const pending=c.getSnapshot();
 assert.equal(pending.active,2);
 assert.equal(pending.verifiedLayout,true);
 assert.equal(pending.checkedAt,undefined);
 assert.equal(pending.diameter,layout.diameter);
 assert.deepEqual(pending.limits,layout.limits);
 await assert.rejects(c.selectProfile(3));
 f.io.request=read;
 await c.poll();
 assert.equal(c.getSnapshot().active,2);
 ctx.mock.timers.tick(1001);
 await c.poll();
 assert.equal(c.getSnapshot().active,1);
 assert.equal(c.getSnapshot().status,'ready');
 assert.equal(c.getSnapshot().error,undefined);
 assert.equal(f.log.length,1);
});

test('late wake restarts stalled reads without restoring any light journal or accepting new firmware',async ctx=>{
 ctx.mock.timers.enable({apis:['Date'],now:500000});
 for(const reason of ['pending','firmware','normal']){
  const f=fixture(),c=f.controller;
  c.start();
  await new Promise(resolve=>setImmediate(resolve));
  ctx.mock.timers.tick(35000);
  f.env.malformed=true;
  await c.poll();
  assert.equal(c.getSnapshot().status,'unavailable');
  f.env.malformed=false;
  if(reason==='pending'){
   f.journal.value=JSON.stringify({profile:2,before:0x1031,at:Date.now()});
   f.bank[SHFW.lights(2)]=0x1031|SHFW.alwaysOn;
  }
  if(reason==='firmware')f.bank[0]=0;
  ctx.mock.timers.tick(1100);
  await c.poll();
  assert.equal(c.getSnapshot().status,reason==='normal'?'ready':reason==='firmware'?'unsupported':'unavailable');
  if(reason==='pending')assert(c.getSnapshot().recovery);
  assert.equal(f.log.length,0);
 }
});

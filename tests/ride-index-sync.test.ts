// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRideIndex,rideBlockBytes,type RideEntry,type RideIndex} from '../server/shared/rideIndex';
import {blockDigest,decodeRide,encodeRide} from '../src/core/rideBlocks';
import {syncIndexedRideHistory,type LocalHistory,type RideTransport} from '../src/core/rideIndexSync';
import {createRideCatalog,revisionKey,rideCacheKey} from '../src/core/rideCatalog';
import {canonicalJson} from '../src/core/canonicalJson';
import {hashCanonical} from '../src/core/canonicalHash';
import {portableRide} from '../src/core/portableVehicleIds';
import type {BackupRide} from '../src/core/dataTransfer';
import type {AccountArchive} from '../src/core/accountArchive';
import type {ItemRevision} from '../src/core/automaticSync';
import {commitDataEntries} from '../src/core/dataStorage';

const noop=async()=>{};
const id='sample',key='ride:'+id,installation='device',zero='0'.repeat(64);
function makeRide(n=101,uid=id):BackupRide{
  const samples=Array.from({length:n},(_,i)=>({fix:{timestamp:i,coordinate:[13.3,42],accuracy:3},
    bluetooth:{vehicleId:'default-scooter',speedKmh:i%12},compass:null}));
  return {summary:{id:uid,name:'Sample',startLabel:'A',endLabel:'B',startedAt:1,endedAt:201,meters:1000,
    samples:n,preview:[],chunks:Math.ceil(n/100),status:'finished',
    vehicle:{id:'default-scooter',name:'Test',maxSpeed:25,ridingLimit:20,kind:'escooter'}},samples} as unknown as BackupRide;
}
async function packed(ride:BackupRide){
  const blocks=new Map<string,Uint8Array>();
  const result=await encodeRide(ride,async(k,b)=>{blocks.set(k,b);});
  return {entry:{id:ride.summary.id,...result,modifiedAt:222},blocks,get:async(k:string)=>blocks.get(k)!};
}
function fakeLocal(ride?:BackupRide,edits:Record<string,{modifiedAt:number;deleted?:boolean}>={}){
  const items=new Map<string,string>([['untouched','preserve']]);
  let fault=false,reads=0,applied=0;
  if(ride){
    items.set('ride-history-ids-v1',JSON.stringify([id]));
    items.set('ride-summary-v1:'+id,JSON.stringify(ride.summary));
    for(let i=0;i<ride.summary.chunks;i++)items.set('ride-samples-v1:'+id+':'+i,JSON.stringify(ride.samples.slice(i*100,i*100+100)));
  }
  const storage={
    getAllKeys:async()=>Array.from(items.keys()),
    getItem:async(k:string)=>items.get(k)??null,
    multiGet:async(keys:string[])=>keys.map(k=>[k,items.get(k)??null] as const),
    multiSet:async(changes:[string,string][])=>{
      for(const [k,v] of changes){items.set(k,v);if(fault){fault=false;throw new Error('disk full');}}
    },
    multiRemove:async(keys:string[])=>keys.forEach(k=>items.delete(k)),
  };
  const io:Parameters<typeof createRideCatalog>[0]={
    storage,edits,installation,summaries:ride?[ride.summary]:[],
    samples:async()=>{reads++;return ride?.samples??[];},exclusive:async fn=>fn(),
    check:()=>{},validateRevisions:()=>{},beforeApply:noop,onChange:()=>{applied++;},
  };
  return {io,items,reads:()=>reads,applied:()=>applied,fail:()=>{fault=true;},
    open:()=>createRideCatalog(io,()=>{})};
}
function remote(data:RideIndex|AccountArchive|null=null,initial=0){
  const files=new Map<string,Uint8Array>();
  let revision=initial;
  const io:RideTransport={
    read:async()=>({data,revision}),blocks:async()=>[...files.keys()],
    get:async hash=>files.get(hash)!,
    put:async(hash,bytes)=>{files.set(hash,bytes);},
    write:async(value,v)=>{
      if(v!==revision)throw new Error('409');
      data=value;
      return {revision:++revision};
    },
  };
  return {files,io};
}
const index=(...items:RideEntry[]):RideIndex=>({schema:2,category:'recorded-rides',items});
test('canonical hash is shared with peer sync, even for empty, multiple chunks and split UTF-8',async()=>{
  for(const n of [0,1,100,101,365]){
    const ride=makeRide(n);
    ride.summary.name='🛵'.repeat(n?2:rideBlockBytes/4+30);
    const {entry,get}=await packed(ride);
    assert.equal(entry.hash,await hashCanonical(ride));
    assert.deepEqual(await decodeRide(entry,get),ride);
    if(!n)assert.equal(entry.blocks.length,2);
  }
  const {entry,get}=await packed(makeRide());
  await assert.rejects(decodeRide({...entry,id:'wrong'},get),/422/);
  await assert.rejects(decodeRide({...entry,hash:zero},get),/502/);
  await assert.rejects(decodeRide(entry,async()=>new Uint8Array([0])),/502/);
  const bytes=new TextEncoder().encode('{"id":"sample"}');
  await assert.rejects(decodeRide({...entry,blocks:[blockDigest(bytes)]},async()=>bytes),/422/);
  const active=makeRide();
  active.summary.status='recording';
  await assert.rejects(encodeRide(active),/409/);
});
test('schema and metadata reject unknown formats, mixed identities and dishonest timestamps',()=>{
  const entry:RideEntry={id,modifiedAt:1,hash:zero,blocks:[zero]};
  for(const data of [null,{...index(entry),extra:true},index(entry,entry),index({...entry,id:'../id'}),
     index({...entry,hash:'invalid'}),index({...entry,modifiedAt:Date.now()+1e6}),index({...entry,deleted:true}),
     index({...entry,blocks:[]}),index({...entry,blocks:['xx']}),index({...entry,blocks:Array(513).fill(zero)})]){
    assert.throws(()=>parseRideIndex(data),/422/);
  }
  assert.deepEqual(parseRideIndex(index(entry)),index(entry));
});
test('local catalog preserves installation IDs, immutable cache, explicit edits, monotonic clocks and rollback',async()=>{
  const local=makeRide(),fake=fakeLocal(local,{[key]:{modifiedAt:241}});
  const a=await fake.open();
  assert.equal(fake.reads(),1);
  assert.equal(a.entries.get(id)?.modifiedAt,241);
  assert.equal(a.entries.get(id)?.hash,await hashCanonical(portableRide(local,installation)));
  await fake.open();
  assert.equal(fake.reads(),1);
  fake.items.set(rideCacheKey,'malformed');
  await fake.open();
  assert.equal(fake.reads(),2);
  const before=Array.from(fake.items.entries());
  const newer=portableRide(makeRide(5),installation);
  newer.summary.name='Updated';
  const rev={hash:await hashCanonical(newer),modifiedAt:444};
  fake.fail();
  await assert.rejects(a.apply(id,rev,newer),/disk full/);
  assert.deepEqual([...fake.items.entries()],before);
  await a.apply(id,rev,newer);
  assert.equal(fake.applied(),1);
  assert.equal(JSON.parse(fake.items.get('ride-summary-v1:'+id)!).vehicle.id,'default-scooter');
  assert.equal(JSON.parse(fake.items.get('ride-samples-v1:'+id+':0')!)[0].bluetooth.vehicleId,'default-scooter');
  assert.equal(fake.items.has('ride-samples-v1:'+id+':1'),false);
  assert.equal(fake.items.get('untouched'),'preserve');
  assert.deepEqual(JSON.parse(fake.items.get(revisionKey)!)[key],rev);
  await assert.rejects(commitDataEntries(fake.io.storage,[[revisionKey,'{}']]),/Invalid backup/);
  const deleted={...rev,deleted:true,modifiedAt:445};
  await a.apply(id,deleted);
  assert.ok(!fake.items.has('ride-summary-v1:'+id));
  fake.io.summaries=[];
  assert.deepEqual((await fake.open()).entries.get(id),deleted);
});
test('locally missing data never turns into a delete; explicit deletion is retained before first sync',async()=>{
  const fake=fakeLocal(makeRide());
  fake.items.delete('ride-samples-v1:'+id+':0');
  await assert.rejects(fake.open(),/incomplete-rides/);
  fake.io.summaries=[];
  await assert.rejects(fake.open(),/incomplete-rides/);
  const missing=fakeLocal();
  missing.items.set(revisionKey,JSON.stringify({[key]:{modifiedAt:234,hash:zero}}));
  assert.equal((await missing.open()).entries.size,0);
  missing.io.edits[key]={deleted:true,modifiedAt:235};
  assert.deepEqual((await missing.open()).entries.get(id),{hash:zero,modifiedAt:235,deleted:true});
});
test('migrates schema 1 with original clocks, retains tombstones, refuses corrupted legacy input',async()=>{
  const item=makeRide(),hash=await hashCanonical(item);
  const old:AccountArchive={category:'recorded-rides',schema:1,value:[item],
    revisions:{[key]:{modifiedAt:290,hash},'ride:gone':{hash:zero,modifiedAt:280,deleted:true}}};
  const {io}=remote(old,4);
  const local=fakeLocal();
  assert.equal(await syncIndexedRideHistory(io,local.open,noop,undefined,async()=>true),undefined);
  assert.equal(await syncIndexedRideHistory(io,local.open,noop),5);
  const result=await io.read();
  assert.deepEqual((result.data as RideIndex).items.map(v=>[v.id,v.modifiedAt]),[['gone',280],[id,290]]);
  assert.equal(local.applied(),2);
  assert.equal(JSON.parse(local.items.get('ride-summary-v1:'+id)!).name,item.summary.name);
  old.revisions![key].hash=zero;
  await assert.rejects(syncIndexedRideHistory(remote(old,6).io,local.open,noop),/502/);
});
test('racing writes restart from current revisions, merge simultaneous rides and apply equal-time deletion',async()=>{
  const first=makeRide(),second=makeRide(2,'other');
  const a=fakeLocal(first),b=await packed(second);
  const r=remote();
  let attempts=0;
  const write=r.io.write;
  r.io.write=async (data,v)=>{
    if(!attempts++){
      for(const [k,bytes] of b.blocks)r.files.set(k,bytes);
      await write(index(b.entry),0);
      throw new Error('409');
    }
    return write(data,v);
  };
  assert.equal(await syncIndexedRideHistory(r.io,a.open,noop),2);
  assert.deepEqual(JSON.parse(a.items.get('ride-history-ids-v1')!),['other',id]);
  const {hash}=await encodeRide(first);
  const deleted:RideEntry={id,hash,modifiedAt:201,deleted:true};
  const other=fakeLocal(first);
  assert.equal(await syncIndexedRideHistory(remote(index(deleted),7).io,other.open,noop),7);
  assert.equal(other.items.has('ride-summary-v1:'+id),false);
});
test('revocation, replacement and recording stop in-flight data from overwriting the wrong state',async()=>{
  const fake=fakeLocal(makeRide()),r=remote();
  let guards=0;
  await assert.rejects(syncIndexedRideHistory(r.io,fake.open,async()=>{if(++guards>1)throw new Error('401');}),/401/);
  assert.equal((await r.io.read()).data,null);
  const a=await fake.open();
  fake.items.set(revisionKey,'{}');
  await assert.rejects(a.apply(id,{hash:zero,modifiedAt:1200,deleted:true}),/409/);
  const stale:LocalHistory={...a,check:()=>{throw new Error('423');}};
  await assert.rejects(syncIndexedRideHistory(r.io,async()=>stale,noop),/423/);
  const invalid=new Map<string,ItemRevision>([[id,{hash:zero,modifiedAt:Infinity}]]);
  await assert.rejects(syncIndexedRideHistory(r.io,async()=>({...a,entries:invalid}),noop),/422/);
});
test('portable structure remains stable for empty summaries and missing optional fields',()=>{
  const value=makeRide(0);
  assert.equal(canonicalJson(portableRide(portableRide(value,installation),installation,true)),canonicalJson(value));
});

test('valid historical rides with nonstandard chunk sizes transfer without changing local boundaries',async()=>{
 const original=makeRide(205);original.summary.chunks=1;
 const local=fakeLocal(original),r=remote();
 local.items.set('ride-samples-v1:'+id+':0',JSON.stringify(original.samples));
 assert.equal(await syncIndexedRideHistory(r.io,local.open,noop),1);
 const other=fakeLocal();
 await syncIndexedRideHistory(r.io,other.open,noop);
 assert.equal(JSON.parse(other.items.get('ride-summary-v1:'+id)!).chunks,3);
 assert.equal(JSON.parse(other.items.get('ride-samples-v1:'+id+':2')!).length,5);
 assert.equal(original.summary.chunks,1);
});

test('missing local ride protects both copies, allows complete rides to sync and never publishes a false success',async()=>{
 const local=fakeLocal(makeRide()),other=await packed(makeRide(5,'missing')),r=remote(index(other.entry),2);
 local.items.set('ride-history-ids-v1',JSON.stringify([id,'missing']));
 local.items.set('ride-summary-v1:missing','not-readable');
 local.io.edits['ride:missing']={modifiedAt:900,deleted:true};
 local.io.allowPartial=true;
 await assert.rejects(syncIndexedRideHistory(r.io,local.open,noop),/incomplete-rides/);
 const saved=await r.io.read();
 assert.equal(saved.revision,3);
 assert.equal((saved.data as RideIndex).items.length,2);
 assert.deepEqual((saved.data as RideIndex).items.find(x=>x.id==='missing'),other.entry);
 assert.equal(local.items.get('ride-summary-v1:missing'),'not-readable');
 assert.equal(local.applied(),0);
 await assert.rejects(syncIndexedRideHistory(r.io,local.open,noop),/incomplete-rides/);
 assert.equal((await r.io.read()).revision,3);
});

test('a stale hash undergoes a fresh sample read on conflict before committing the index',async()=>{
 const ride=makeRide(),fake=fakeLocal(ride),r=remote();
 const old=(await fake.open()).entries.get(id)!;
 ride.samples[0].fix.accuracy=5;
 let snapshots=0;
 const revision=await syncIndexedRideHistory(r.io,(_,attempt)=>{
  snapshots++;fake.io.refreshHashes=attempt>0;return fake.open();
 },noop);
 assert.equal(revision,1);assert.equal(snapshots,2);
 const current=(await r.io.read()).data as RideIndex;
 assert.notEqual(current.items[0].hash,old.hash);
 assert.equal((await decodeRide(current.items[0],async hash=>r.files.get(hash)!)).samples[0].fix.accuracy,5);
});

test('an unrelated setting or place edit does not invalidate a ride snapshot',async()=>{
 const {rideEditEpoch,dataEditEpoch,noteDataMutation,refreshAppData}=await import('../src/services/dataChange');
 const rides=rideEditEpoch(),all=dataEditEpoch();
 noteDataMutation('other');
 assert.equal(rideEditEpoch(),rides);
 assert.equal(dataEditEpoch(),all+1);
 noteDataMutation('rides');
 assert.equal(rideEditEpoch(),rides+1);
 refreshAppData();
 assert.equal(rideEditEpoch(),rides+2);
});

// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {gzipSync} from 'node:zlib';
import express from 'express';
import {rideFileRouter} from '../server/accountRideFiles';
import {accountArchive} from '../server/accountArchive';
import {rideBlockBytes} from '../server/shared/rideIndex';
import {rideTransport} from '../src/core/rideTransport';
import {blockDigest,encodeRide} from '../src/core/rideBlocks';
import {syncIndexedRideHistory,type LocalHistory} from '../src/core/rideIndexSync';
import type {BackupRide} from '../src/core/dataTransfer';

const noop=async()=>{};
const issuer='https://id.xcenter.it';
const appId='test-only';
const root='/v1/apps/'+appId+'/';
const json=(data:unknown,status=200)=>Response.json(data,{status});
type File={id:string;name:string;size:number;created:number;sha256:string;data:Buffer};
function fakeProvider(){
  const files=new Map<string,File>(),temporary=new Map<string,File>();
  const records=new Map<string,{data:unknown;revision:number}>();
  let uploadCount=0,quota=false,throttled=false;
  const fetcher:typeof fetch=async(input,init)=>{
    const url=new URL(String(input)),path=url.pathname.slice(root.length);
    assert.equal(url.origin,issuer);
    assert.ok(url.pathname.startsWith(root));
    const headers=new Headers(init?.headers);
    assert.equal(headers.get('authorization'),'Bearer mock');
    const body=init?.body&&JSON.parse(String(init.body));
    const verb=init?.method??'GET';
    if(path.startsWith('data/velunivo-recorded-rides/')){
      const current=records.get(path);
      if(verb==='GET')return current?json({...current,shared:false,public:false}):json({},404);
      if(headers.get('if-match')!==JSON.stringify(String(current?.revision??0)))return json({},412);
      if(verb==='DELETE'){records.delete(path);return json({});}
      assert.equal(body.public,false);
      assert.deepEqual(body.readers,[]);
      const value={revision:(current?.revision??0)+1,data:body.data};
      records.set(path,value);
      return json(value);
    }
    if(path==='files'){
      const offset=Number(url.searchParams.get('cursor')??0);
      const page=[...files.values()].slice(offset,offset+4).map(({data:_,...info})=>info);
      return json({files:page,nextCursor:offset+4<files.size?String(offset+4):null,folders:[]});
    }
    if(path==='files/uploads'){
      if(throttled)return Response.json({}, {status:429,headers:{'Retry-After':'4'}});
      if(quota)return json({error:'App storage quota exceeded.'},409);
      const id=randomUUID();
      assert.equal(body.browseable,false);
      assert.equal(body.editable,false);
      assert.equal(body.writable,false);
      assert.match(body.name,/^vr2-[\w-]{43}\.gz$/);
      assert.ok(body.size<=rideBlockBytes+4096);
      temporary.set(id,{...body,id,created:Date.now(),data:Buffer.alloc(0)});
      return json({id,size:body.size,chunkSize:128*1024});
    }
    const id=path.split('/').pop()!;
    if(path.startsWith('files/uploads/')){
      const file=temporary.get(id)!;
      if(verb==='PUT'){
        assert.equal(body.position,file.data.length);
        file.data=Buffer.concat([file.data,Buffer.from(body.content,'base64')]);
        return json({received:file.data.length});
      }
      temporary.delete(id);
      if(verb==='DELETE')return json({ok:true});
      assert.equal(file.data.length,file.size);
      file.sha256=createHash('sha256').update(file.data).digest('hex');
      files.set(id,file);uploadCount++;
      return json({id});
    }
    const file=files.get(id);
    if(!file)return json({},404);
    if(verb==='DELETE'){files.delete(id);return json({ok:true});}
    return new Response(new Uint8Array(file.data));
  };
  return {fetcher,files,records,uploads:()=>uploadCount,throttle:(v:boolean)=>{throttled=v;},quota:(v:boolean)=>{quota=v;}};
}

function ride(id:string,kb:number):BackupRide{
  // Unique data makes the provider exercise multiple pages and chunked writes.
  const pad=randomBytes(kb*768).toString('base64');
  const samples=Array.from({length:kb},(_,i)=>({fix:{timestamp:i+1,coordinate:[0,0],accuracy:4},
    compass:null,accelerometer:null,gyroscope:null,pad:pad.slice(i*1024,i*1024+1024)}));
  return {summary:{id,name:'Città 🚲',startLabel:'A',endLabel:'B',startedAt:1,endedAt:2,meters:1000,
    samples:samples.length,preview:[],chunks:Math.ceil(kb/100),status:'finished',
    vehicle:{id:'s',name:'Test',maxSpeed:25,ridingLimit:20,kind:'escooter'}},samples} as unknown as BackupRide;
}
test('real HTTP, gzip, broker, paged SDK, account pointer and incremental multi-device merge',async t=>{
  const provider=fakeProvider(),app=express();
  const archive=accountArchive(issuer,appId,'mock','recorded-rides',provider.fetcher);
  const api='/api/account/archive/recorded-rides';
  app.use(api,rideFileRouter(issuer,appId,async req=>({
    token:'mock',subject:'test-subject',accessExpiresAt:Date.now()+60000,expiresAt:Date.now()+60000,
    binding:'device',canSync:true,portableSync:req.get('x-deny')!=='yes',profile:{},
  }),provider.fetcher));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const address=server.address();
  if(!address||typeof address==='string')throw new Error('test server unavailable');
  const base='http://127.0.0.1:'+address.port;
  const headers={'X-Sync-Binding':'device'};
  const get=(path:string,init?:RequestInit)=>fetch(base+api+'/'+path,init);
  assert.equal((await get('blocks')).status,401);
  assert.equal((await get('index',{headers:{...headers,'x-deny':'yes'}})).status,403);
  const io=rideTransport('device',noop,async(path,init)=>{
    if(path.includes('/blocks/')&&init?.method==='PUT'){
      assert.equal(new Headers(init.headers).get('Content-Type'),'application/gzip');
      assert.equal(new Headers(init.headers).has('Content-Encoding'),false);
    }
    const response=await fetch(base+'/api/account/'+path,init);
    if(!response.ok)throw new Error(String(response.status));
    return response;
  });
  assert.deepEqual(await io.read(),{revision:0,data:null});
  // A bad client cannot bypass the 768 KiB plaintext limit or hash check by compressing twice.
  const legacy=async(bytes:Uint8Array,mime='application/octet-stream',encoding?:string,raw=gzipSync(bytes))=>{
    const body=Uint8Array.from(raw).buffer;
    return get('blocks/'+blockDigest(bytes),{method:'PUT',body,
      headers:{...headers,'Content-Type':mime,...(encoding?{'Content-Encoding':encoding}:{})}});
  };
  assert.equal((await legacy(new Uint8Array(rideBlockBytes+1),'application/gzip')).status,413);
  assert.equal((await legacy(new Uint8Array(1),'application/gzip',undefined,Buffer.from([31,139,8]))).status,422);
  assert.equal((await legacy(new Uint8Array(1),'application/gzip',undefined,gzipSync(new Uint8Array(4)))).status,422);
  provider.throttle(true);
  const limited=await legacy(new Uint8Array(20));
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('Retry-After'),'4');
  provider.throttle(false);
  const bad='0'.repeat(64);
  await assert.rejects(io.put(bad,new Uint8Array(4)),/^Error: 422$/);
  await assert.rejects(io.write({category:'recorded-rides',schema:2,items:[{id:'one',hash:bad,modifiedAt:1,blocks:[bad]}]},0),/409/);
  const bytes=new Uint8Array(34);
  provider.quota(true);
  await assert.rejects(io.put(blockDigest(bytes),bytes),/413/);
  provider.quota(false);
  const large=process.env.VELUNIVO_TEST_80MB==='1';
  const rides=new Map<string,BackupRide>();
  let total=0;
  const a:LocalHistory={entries:new Map(),read:async id=>rides.get(id)!,apply:async()=>assert.fail('unexpected import'),check:()=>{}};
  for(let i=0;i<(large?16:3);i++){
    const item=ride('ride-'+i,large?5120:1110);
    total+=Buffer.byteLength(JSON.stringify(item));
    rides.set(item.summary.id,item);
    a.entries.set(item.summary.id,{modifiedAt:100,hash:(await encodeRide(item)).hash});
  }
  if(large)assert.ok(total>80*1024**2);
  const progress:number[]=[];
  let writes=0;
  const interrupted={...io,put:async(hash:string,bytes:Uint8Array)=>{
    if(writes++===2)throw new Error('offline');
    return io.put(hash,bytes);
  }};
  await assert.rejects(syncIndexedRideHistory(interrupted,async()=>a,noop),/offline/);
  assert.equal(provider.uploads(),2);
  assert.deepEqual(await io.read(),{revision:0,data:null});
  assert.equal(await syncIndexedRideHistory(io,async()=>a,noop,v=>progress.push(v)),1);
  assert.ok(progress.every((v,i)=>!i||v>progress[i-1]));
  const firstWrites=provider.uploads();
  assert.equal(firstWrites,provider.files.size);
  assert.equal(firstWrites,(await io.blocks()).length);
  assert.equal(await syncIndexedRideHistory(io,async()=>a,noop),1);
  assert.equal(provider.uploads(),firstWrites);
  await assert.rejects(archive.read(),{status:426});
  await assert.rejects(archive.write(1,{}),{status:426});
  await assert.rejects(archive.remove(1),{status:426});
  let received=0;
  const b:LocalHistory={entries:new Map(),read:async()=>assert.fail('unexpected read'),check:()=>{},
    async apply(id,revision,data){
      assert.deepEqual(data,rides.get(id));
      this.entries.set(id,revision);
      received++;
    }};
  assert.equal(await syncIndexedRideHistory(io,async()=>b,noop),1);
  assert.equal(received,rides.size);
  const first=rides.get('ride-0')!;
  first.summary.name='Updated name';
  a.entries.set('ride-0',{modifiedAt:101,hash:(await encodeRide(first)).hash});
  assert.equal(await syncIndexedRideHistory(io,async()=>a,noop),2);
  assert.equal(provider.uploads(),firstWrites+1);
  assert.equal(await syncIndexedRideHistory(io,async()=>b,noop),2);
  assert.equal(received,rides.size+1);
  // A 2.9.1 iPhone (header), Android (stripped header) or a transparent
  // transport can submit identical bytes. Repeating an upload is harmless.
  const legacyBytes=randomBytes(rideBlockBytes);
  const oldType='application/octet-stream';
  assert.equal((await legacy(legacyBytes,oldType,'gzip')).status,204);
  assert.equal((await legacy(legacyBytes)).status,204);
  assert.equal((await legacy(legacyBytes,oldType,undefined,legacyBytes)).status,204);
  assert.equal((await legacy(legacyBytes,oldType,'gzip',gzipSync(gzipSync(legacyBytes)))).status,204);
  assert.equal(provider.uploads(),firstWrites+2);
  assert.deepEqual(await io.get(blockDigest(legacyBytes)),new Uint8Array(legacyBytes));
  const file=Array.from(provider.files.values())[0];
  file.data[0]^=1;
  const hash=Buffer.from(file.name.slice(4,-3),'base64url').toString('hex');
  await assert.rejects(io.get(hash),/502/);
  assert.equal((await get('index',{method:'DELETE',headers})).status,428);
  assert.equal((await get('index',{method:'DELETE',headers:{...headers,'If-Match':'"2"'}})).status,204);
  assert.equal(provider.files.size,0);
  assert.deepEqual(await io.read(),{revision:0,data:null});
  t.diagnostic('Restored '+total+' raw bytes across '+firstWrites+' private files. A label edit transferred one file.');
});

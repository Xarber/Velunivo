// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {rideTransport} from '../src/core/rideTransport';
import {blockDigest} from '../src/core/rideBlocks';
import {syncFailure,syncFailureMessage} from '../src/core/accountSyncStatus';

const bytes=new Uint8Array([0,5,21,0,223,230,200]);
const hash=blockDigest(bytes);
const noop=async()=>{};
test('a transient upload failure retains the binding and retries just that block',async()=>{
  let authorized=0,requests=0;
  const delays:number[]=[],stages:string[]=[];
  const io=rideTransport('device',async()=>{authorized++;},async(path,init)=>{
    assert.equal(path,'archive/recorded-rides/blocks/'+hash);
    assert.equal(new Headers(init!.headers).get('X-Sync-Binding'),'device');
    assert.deepEqual(new Uint8Array(gunzipSync(new Uint8Array(init!.body as ArrayBuffer))),bytes);
    requests++;
    if(requests===1)throw new TypeError('Network request failed');
    if(requests===2)throw Object.assign(new Error('429'),{retryAfter:'7'});
    return new Response(null,{status:204});
  },{stage:s=>stages.push(s),wait:async delay=>{delays.push(delay);}});
  await io.put(hash,bytes);
  assert.equal(authorized,3);assert.equal(requests,3);
  assert.deepEqual(delays,[600,7000]);
  assert.deepEqual(stages,['uploading','retrying','uploading','retrying','uploading']);
});

test('retry never runs after consent is revoked or a ride begins',async()=>{
  for(const reason of ['403','423','401']){
    let enabled=true,requests=0;
    const io=rideTransport('device',async()=>{if(!enabled)throw new Error(reason);},
      async()=>{requests++;throw new Error('503');},{wait:async()=>{enabled=false;}});
    await assert.rejects(io.blocks(),{message:reason});
    assert.equal(requests,1);
  }
});

test('conflicts, invalid data and quota errors do not get automatic transport retries',async()=>{
  for(const reason of ['401','403','404','409','412','413','422','426','507','declined']){
    let requests=0;
    const io=rideTransport('device',noop,async()=>{requests++;throw new Error(reason);},
      {wait:async()=>assert.fail('non-transient failure')});
    await assert.rejects(io.get(hash),{message:reason});
    assert.equal(requests,1);
  }
});

test('retry is bounded and ambiguous commit responses are never replayed',async()=>{
  let count=0;
  const io=rideTransport('device',noop,async()=>{count++;throw new Error('503');},{wait:noop});
  await assert.rejects(io.read(),/503/);assert.equal(count,3);
  await assert.rejects(io.write({category:'recorded-rides',schema:2,items:[]},1),/503/);
  assert.equal(count,4);
  const limited=rideTransport('device',noop,async()=>{
    count++;throw Object.assign(new Error('429'),{retryAfter:'120'});
  },{wait:noop});
  await assert.rejects(limited.get(hash),/429/);assert.equal(count,5);
});

test('interrupted response bodies are retried, with no hidden progress loss',async()=>{
  let count=0;
  const io=rideTransport('device',noop,async()=>{
    count++;
    if(count===1)return new Response(new ReadableStream({start(s){s.error(new TypeError('Failed to fetch'));}}));
    return new Response(bytes);
  },{wait:noop});
  assert.deepEqual(await io.get(hash),bytes);
  assert.equal(count,2);
});

test('sync diagnostics retain the failed step and fraction but never an account, ride name or error payload',()=>{
  const step={category:'recorded-rides',stage:'uploading'} as const;
  const privateError=new Error('private ride name and ID');
  assert.deepEqual(syncFailure(privateError,step,.615),{...step,error:'unknown',at:62});
  assert.equal(syncFailure(new Error('503'),step,0).at,0);
  assert.equal(syncFailure(new Error('This is not a valid Velunivo backup.'),step).error,'invalid');
  assert.equal(syncFailure(Object.assign(new Error('secret'),{name:'AbortError'}),step).error,'timeout');
  assert.match(syncFailureMessage('413'),/storage/);
  assert.match(syncFailureMessage('403'),/permissions/);
  assert.match(syncFailureMessage('409'),/changed/);
  assert.match(syncFailureMessage('503'),/temporarily/);
  assert.match(syncFailureMessage('422'),/verified/);
  assert.match(syncFailureMessage('timeout'),/connection/);
  assert.match(syncFailureMessage('reauthorize'),/Sign in/);
});

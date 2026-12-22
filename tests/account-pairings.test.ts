// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import express from 'express';
import {accountPairings,pairingEnvelope} from '../server/accountPairings';
import {parsePairingData,mergePairingData,type PairingData} from '../server/shared/pairingData';
import {defaultGarage} from '../src/core/vehicles';
import {accountKeys,applyMatchedKey,pairedGarage,scooterKeySyncAllowed} from '../src/core/accountPairings';
import {clearPendingKeys,stagePendingKeys,takePendingKey} from '../src/bluetooth/accountKeyCache';
import type {Association} from '../src/bluetooth/types';

const key={vehicleId:'default-scooter',serial:'TEST-12345',associatedAt:100,miToken:'ab'.repeat(12)};
const data:PairingData={schema:1,keys:[key]};
const association:Association={
  schema:1,vehicleId:key.vehicleId,device:{id:'local-radio',name:'test',rssi:-30,services:[]},
  pluginId:'xiaomi-m365-v1',vehicleType:'electric_scooter',identity:{model:'test',serial:key.serial},
  credentials:{miToken:key.miToken,otherSecret:'private'},associatedAt:key.associatedAt,
};

test('native exchange requires iOS reduced protection, Vehicles and optional key sync',()=>{
  for(const [ios,unsafe,vehicles] of [[false,true,true],[true,false,true],[true,true,false]]){
    assert(!scooterKeySyncAllowed(ios,unsafe,vehicles,'on'));
  }
  assert(!scooterKeySyncAllowed(true,true,true,'off'));
  assert(scooterKeySyncAllowed(true,true,true,null));
  const map=pairedGarage(defaultGarage,'phone');
  assert.equal(map.size,1);
  assert.deepEqual(accountKeys([association,{...association,simulated:true}],map),{
    schema:1,keys:[{...key,vehicleId:'vehicle-phone-default-scooter'}],
  });
  assert.deepEqual(accountKeys([{...association,credentials:{}},{...association,pluginId:'other'}],map).keys,[]);
});

test('reject invalid, unbounded, duplicate or unrecognized credential fields and preserve unrelated local addresses',()=>{
  for(const invalid of [{...key,deviceId:'radio'},{...key,vehicleId:'sharing-scooter'},{...key,associatedAt:Date.now()+1000000},
      {...key,miToken:'not-a-key'},{...key,serial:''},{...key,vehicleId:'../one'}]){
    assert.throws(()=>parsePairingData({schema:1,keys:[invalid]}));
  }
  assert.throws(()=>parsePairingData({schema:1,keys:[key,key]}));
  assert.throws(()=>parsePairingData({...data,profile:{}}));
  const newer={...key,miToken:'df'.repeat(12),associatedAt:101};
  const merged=mergePairingData(data,{schema:1,keys:[newer,{...key,vehicleId:'second'}]},new Set([key.vehicleId,'second']));
  assert.deepEqual(merged.keys,[newer,{...key,vehicleId:'second'}]);
  assert.equal(applyMatchedKey(association,{...newer,serial:'other-serial'}),association);
  assert.equal(applyMatchedKey(association,{...newer,vehicleId:'another'}),association);
  const updated=applyMatchedKey(association,newer);
  assert.equal(updated.credentials?.miToken,newer.miToken);
  assert.equal(updated.device.id,'local-radio');
  assert.equal(updated.credentials?.otherSecret,'private');
  assert.equal(applyMatchedKey(updated,key),updated);
});

test('pending key is one-use and canceled by sign-out or expiry, including during an access check',async()=>{
  const ready=async()=>true;
  stagePendingKeys([key]);
  assert(!await takePendingKey(key.vehicleId,async()=>false));
  const results=await Promise.all([takePendingKey(key.vehicleId,ready),takePendingKey(key.vehicleId,ready)]);
  assert.equal(results.filter(Boolean).length,1);
  stagePendingKeys([key]);
  assert(!await takePendingKey(key.vehicleId,async()=>{clearPendingKeys();return true;}));
  const real=Date.now;
  try{
    stagePendingKeys([key]);
    Date.now=()=>real()+150001;
    assert(!await takePendingKey(key.vehicleId,ready));
  }finally{Date.now=real;clearPendingKeys();}
});

test('scooter key envelope is isolated by account and application and rejects corrupted data',()=>{
  const crypto=pairingEnvelope('client','fixture','one');
  const box=crypto.seal(data);
  assert.notEqual(box.box,crypto.seal(data).box);
  assert(!JSON.stringify(box).includes(key.serial));
  assert.deepEqual(crypto.open(box),data);
  assert.throws(()=>pairingEnvelope('client','fixture','two').open(box));
  assert.throws(()=>pairingEnvelope('another','fixture','one').open(box));
  assert.throws(()=>crypto.open({...box,box:'not-valid'}));
});

test('broker gates access before contacting ID, uses private revisioned storage and exposes only metadata for removal',async()=>{
  const app=express(),send=globalThis.fetch;
  let native=true,webPairingAccess=false;
  const session={canSync:true,subject:'one',binding:'test',portableSync:true,token:'fixture',profile:{},accessExpiresAt:0,expiresAt:0};
  app.all('/pairings',express.json(),(req,res)=>accountPairings(req,res,{...session,native,webPairingAccess},'client','fixture'));
  const server=createServer(app).listen(0,'127.0.0.1');
  await once(server,'listening');
  try{
    const address=server.address();assert(address&&typeof address!=='string');
    const url='http://127.0.0.1:'+address.port+'/pairings';
    const auth={Authorization:'Bearer '+'a'.repeat(64)};
    const headers={...auth,'X-Pairing-Consent':'enabled','Content-Type':'application/json'};
    let calls=0,stored:{data:unknown;public:boolean;readers:string[]}|undefined,shared=false;
    globalThis.fetch=async(path,init)=>{
      calls++;
      assert.equal(path,'https://id.xcenter.it/v1/apps/client/data/velunivo-scooter-keys/current');
      const sent=new Headers(init!.headers);
      assert.equal(sent.get('Authorization'),'Bearer fixture');
      if(init!.method==='PUT'){
        if(sent.get('If-Match')!=='"0"')return Response.json({}, {status:412});
        stored=JSON.parse(String(init!.body));
        return Response.json({revision:1});
      }
      if(init!.method==='DELETE'){
        assert.equal(sent.get('If-Match'),'"1"');
        return new Response(null,{status:204});
      }
      return Response.json({...stored,revision:1,shared});
    };
    assert.equal((await send(url)).status,403);
    assert.equal((await send(url,{headers:auth})).status,403);
    assert.equal((await send(url,{headers:{...headers,Origin:'https://velunivo.xcenter.it'}})).status,403);
    native=false;assert.equal((await send(url,{headers})).status,403);native=true;
    const put=(revision?:number)=>send(url,{method:'PUT',headers:{...headers,...(revision==null?{}:{'If-Match':'"'+revision+'"'})},body:JSON.stringify(data)});
    assert.equal((await put()).status,428);
    assert.equal(calls,0);
    assert.equal((await put(0)).status,200);
    assert.equal(stored!.public,false);assert.deepEqual(stored!.readers,[]);
    assert(!JSON.stringify(stored).includes(key.miToken));
    assert.deepEqual(await (await send(url,{headers})).json(),{revision:1,data});
    assert.deepEqual(await (await send(url+'?metadata=1',{headers:auth})).json(),{revision:1});
    assert.equal((await put(1)).status,412);
    native=false;
    const browserHeaders={'Sec-Fetch-Site':'same-origin','X-Sync-Binding':'test','X-Pairing-Consent':'enabled'};
    const getWeb=(extra={})=>send(url,{headers:{...browserHeaders,...extra}});
    assert.equal((await getWeb()).status,403);
    webPairingAccess=true;
    const n=calls;
    for(const bad of [{...auth},{'Sec-Fetch-Site':'same-site'},{'Sec-Fetch-Site':'cross-site'},
      {'X-Sync-Binding':'another'},{'X-Pairing-Consent':'no'},{Origin:'https://other.example'}]){
      assert.equal((await getWeb(bad)).status,403);
    }
    assert.equal(calls,n);
    assert.deepEqual(await (await getWeb()).json(),{revision:1,data});
    assert.equal((await send(url,{method:'PUT',headers:{...browserHeaders,Origin:'https://velunivo.xcenter.it',
      'If-Match':'"0"','Content-Type':'application/json'},body:JSON.stringify(data)})).status,200);
    webPairingAccess=false;
    assert.equal((await getWeb()).status,403);
    native=true;
    shared=true;
    assert.equal((await send(url,{headers})).status,503);
    assert.equal((await send(url,{method:'DELETE',headers:{...auth,'If-Match':'"1"'}})).status,204);
  }finally{globalThis.fetch=send;server.close();server.closeAllConnections();}
});

test('a browser needs account consent, usable local storage, Vehicles and its own explicit permission',async()=>{
  for(const [ready,vehicles,preference,grant] of [
    [false,true,'on',true],[true,false,'on',true],[true,true,null,true],
    [true,true,'off',true],[true,true,'on',false],
  ] as const)assert(!scooterKeySyncAllowed(false,ready,vehicles,preference,grant));
  assert(scooterKeySyncAllowed(false,true,true,'on',true));
  stagePendingKeys([key],async()=>false);
  assert(!await takePendingKey(key.vehicleId,async()=>true));
  stagePendingKeys([key],async()=>{clearPendingKeys();return true;});
  assert(!await takePendingKey(key.vehicleId,async()=>true));
});

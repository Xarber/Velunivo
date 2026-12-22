// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {type TrackedItem,createUserClient} from '../server/vendor/xcenter-id/index.js';
import {publishObservation} from '../server/accountTrackedVehicles';
import {parseVehicleObservation,type VehicleObservation} from '../server/shared/trackedVehicle';
import {createVehiclePublisher,vehicleObservation,trackedHandle,changedVehicle} from '../src/core/vehicleTracking';
import type {Association,BridgeSnapshot} from '../src/bluetooth/types';
import {createVehicle} from '../src/core/vehicles';

const time=Date.UTC(2026,0,1);
const vehicle={...createVehicle('escooter','one'),name:'Test',rangeKm:35};
const association:Association={schema:1,vehicleId:'one',vehicleType:'electric_scooter',pluginId:'xiaomi-m365-v1',
  device:{id:'local',name:'Test',rssi:-60,services:[]},identity:{model:'Example',serial:'TEST-ONLY-1'},associatedAt:1};
const handle=trackedHandle('user',association)!;
const snapshot:BridgeSnapshot={state:'connected',message:'',connectedAt:time-2000,vehicleId:'one',pluginId:association.pluginId,
  device:association.device,fields:{batteryPercent:{value:40,unit:'%',source:'vehicle',timestamp:time-500},
    odometer:{value:12400,unit:'m',source:'vehicle',timestamp:time-500}},extensions:{}};
const fix={coordinate:[1,2] as [number,number],accuracy:4,timestamp:time};
const value:VehicleObservation={handle,name:'Test',battery:40,rangeKm:14,odometerKm:12.4,accuracy:4,latitude:2,longitude:1,at:time};
const id='00000000-0000-4000-8000-000000000001';

test('location comes from a fresh fix during a matching real connection, with measured and calculated data kept distinct',()=>{
  assert.equal(handle.length,64);
  assert.notEqual(handle,trackedHandle('other',association));
  assert.equal(handle,trackedHandle('user',{...association,device:{...association.device,id:'other phone'}}));
  assert.equal(trackedHandle('user',{...association,simulated:true}),undefined);
  assert.equal(trackedHandle('user',{...association,vehicleId:'sharing-scooter'}),undefined);
  assert.deepEqual(vehicleObservation(handle,vehicle,association,snapshot,fix,time),value);
  for(const obs of [{...fix,timestamp:time-2500},{...fix,timestamp:time+5},{...fix,accuracy:55},undefined])
    assert(!vehicleObservation(handle,vehicle,association,snapshot,obs,time));
  for(const state of [{...snapshot,simulated:true},{...snapshot,vehicleId:'two'},{...snapshot,fields:{}},
      {...snapshot,state:'disconnected' as const},{...snapshot,device:{...association.device,id:'wrong'}}])
    assert(!vehicleObservation(handle,vehicle,association,state,fix,time));
  const stale={...snapshot,fields:{...snapshot.fields,batteryPercent:{...snapshot.fields.batteryPercent!,timestamp:time-4000}}};
  assert.deepEqual(vehicleObservation(handle,vehicle,association,stale,fix,time),{...value,rangeKm:undefined,battery:undefined});
});

test('broker rejects extra data, impossible readings, old positions and attempted item overrides',()=>{
  assert.deepEqual(parseVehicleObservation(value,time),value);
  for(const invalid of [{...value,locationHistory:[]},{...value,handle:'serial'},{...value,name:'\n'},
    {...value,id},{...value,latitude:123},{...value,longitude:-201},{...value,accuracy:0},
    {...value,odometerKm:-10},{...value,battery:undefined},{...value,rangeKm:NaN},
    {...value,battery:108},{...value,at:time-121000}]){
    assert.throws(()=>parseVehicleObservation(invalid,time));
  }
});

test('throttle, coalesce, finish with last vehicle location and abort pending work on consent withdrawal',async()=>{
  let now=time,complete=()=>{};
  const block=new Promise<void>(resolve=>{complete=resolve;});
  let sentSignal:AbortSignal|undefined;
  const sent:VehicleObservation[]=[];
  const publisher=createVehiclePublisher(async(v,signal)=>{sentSignal=signal;sent.push(v);await block;return v.at;},()=>now);
  const started=publisher.offer(value);
  now+=1200;
  const moved={...value,at:now,longitude:1.002};
  const flush=publisher.offer(moved);
  void publisher.finish();
  assert.equal(sent.length,1);
  complete();await started;await flush;
  assert.deepEqual(sent,[value,moved]);
  assert(!changedVehicle(value,moved));
  assert(changedVehicle(value,{...moved,at:time+300000}));
  assert(!changedVehicle(value,{...value,at:time+300000}));
  publisher.stop();
  assert(sentSignal?.aborted);
  await publisher.offer({...value,at:now+300000});
  assert.equal(sent.length,2);
});

function provider(){
  let pointer:unknown=undefined,rev=0,creates=0,changes=0,loseResponse=false,race=false;
  const items:TrackedItem[]=[];
  const user=createUserClient({clientId:'client',getAccessToken:()=> 'fixture',fetch:async(url,init)=>{
    const headers=new Headers(init!.headers);
    const body=init?.body?JSON.parse(String(init.body)):undefined;
    assert.equal(headers.get('Authorization'),'Bearer fixture');
    assert.equal(init?.redirect,'error');
    if(String(url).includes('/data/')){
      if(!body)return rev?Response.json({data:pointer,revision:rev,public:false,shared:false}):Response.json({},{status:404});
      if(headers.get('If-Match')!=='"'+rev+'"')return Response.json({},{status:409});
      assert.equal(body.public,false);assert.deepEqual(body.readers,[]);
      pointer=body.data;
      return Response.json({revision:++rev});
    }
    assert.equal(String(url),'https://id.xcenter.it/v1/tracked-items');
    if(!body)return Response.json({items});
    assert.equal(body.action,'save');
    assert(!JSON.stringify(body).includes(handle));assert(!JSON.stringify(body).includes('TEST-ONLY'));
    if(!body.id){
      creates++;
      items.push({id,revision:1,client:'client',actor:'client',updated:time,data:body.data});
      if(loseResponse)throw new Error('lost response');
      return Response.json({id,revision:1},{status:201});
    }
    assert.equal(body.id,id);
    if(race){
      race=false;items[0].revision++;items[0].data.fields?.push({icon:'cube',label:'My field',value:1});
      return Response.json({},{status:409});
    }
    assert.equal(body.revision,items[0].revision);
    items[0].data=body.data;items[0].revision++;changes++;
    return Response.json({id,revision:items[0].revision});
  }});
  return {send:(v:VehicleObservation,linked=false)=>publishObservation(user,'client',v,linked,new AbortController().signal),
    race(){race=true;},lose(){loseResponse=true;},items,counts:()=>[creates,changes]};
}

test('two phones converge on one record, preserve user fields on conflicts and ignore older locations',async()=>{
  const mock=provider();
  const results=await Promise.allSettled([mock.send(value),mock.send(value)]);
  assert(results.some(result=>result.status==='fulfilled'));
  assert.deepEqual(mock.counts(),[1,0]);
  mock.race();
  const later={...value,at:time+2000,latitude:2.1};
  assert.deepEqual(await mock.send(later),{at:later.at});
  assert.deepEqual(await mock.send(value),{at:later.at});
  assert.deepEqual(mock.counts(),[1,1]);
  assert.equal(mock.items[0].data.location?.latitude,2.1);
  assert.equal(mock.items[0].data.fields?.at(-1)?.label,'My field');
});

test('recovery after a lost creation receipt never recreates missing or cross-application items',async()=>{
  const mock=provider();
  await assert.rejects(mock.send(value,true),/410/);
  mock.lose();await assert.rejects(mock.send(value),/lost response/);
  await mock.send(value);
  assert.deepEqual(mock.counts(),[1,0]);
  mock.items[0].client='other';
  await assert.rejects(mock.send(value),/410/);
  mock.items.length=0;
  await assert.rejects(mock.send(value),/410/);
  assert.deepEqual(mock.counts(),[1,0]);
});

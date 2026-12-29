// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {afterFirstPaint} from '../src/core/idleWork';
import {createRideArchive,type ArchiveStorage} from '../src/core/rideArchive';
import {learnedPace,measuredPace,readPaceWindow,type RidePace} from '../src/core/learnedEta';
import {sortVehicles,vehicleUsage} from '../src/core/vehicleUsage';
import type {RecordedRide,RideSample} from '../src/core/recordings';
import {restoreReportedBatteries,type LastBattery} from '../src/core/lastBattery';
import {rideReliability} from '../src/core/rideReliability';
import {createVehicle,sharingVehicle} from '../src/core/vehicles';

import {readLocalPaces,paceWindowKey,paceSourceKey} from '../src/core/paceWindowCache';
import {commitDataEntries,transferableKey} from '../src/core/dataStorage';

const vehicle={...createVehicle('ebike','commute'),maxSpeed:25,ridingLimit:25};
const samples:RideSample[]=Array.from({length:11},(_,i)=>({
  fix:{coordinate:[0,i*.00033],speed:3.6,accuracy:4,timestamp:i*10000},
  gyroscope:null,accelerometer:null,compass:null,
}));
function row(id:string,patch:Partial<RecordedRide>={}):RecordedRide{
  return {id,vehicle,startedAt:1,endedAt:100001,startLabel:'A',endLabel:'B',name:'Trip '+id,
    status:'finished',chunks:1,meters:360,samples:samples.length,preview:[],reliability:rideReliability(samples),
    pathCleanupVersion:2,energyAnalysisVersion:2,...patch};
}
function fixture(n=1){
  const data=new Map<string,string>();
  const ids=Array.from({length:n},(_,i)=>String(i));
  for(const id of ids)data.set('ride-summary-v1:'+id,JSON.stringify(row(id)));
  data.set('ride-history-ids-v1',JSON.stringify(ids));
  const calls={index:0,batches:0};
  const db:ArchiveStorage={
    async getItem(key){if(key==='ride-history-ids-v1')calls.index++;return data.get(key)??null;},
    async setItem(k,v){data.set(k,v);},
    async multiGet(keys){calls.batches++;return keys.map(k=>[k,data.get(k)??null] as const);},
    async multiSet(entries){for(const [k,v] of entries)data.set(k,v);},
    async multiRemove(keys){for(const k of keys)data.delete(k);},
  };
  return {calls,db,data};
}

test('eight overlapping consumers read 1,000 summaries once and receive independent arrays',async()=>{
  const {db,calls}=fixture(1000),archive=createRideArchive(db);
  const copies=await Promise.all(Array.from({length:8},()=>archive.recordedRides()));
  assert.deepEqual(calls,{index:1,batches:20});
  copies[0].pop();
  assert.equal(copies[1].length,1000);
  assert.equal(copies[2][0],copies[3][0]);
  await archive.recordedRides();
  assert.equal(calls.index,2);
});
test('a queued edit, import, removal, live flag and revision each split snapshots',async()=>{
  const {db,calls,data}=fixture();
  let rev=0;
  const a=createRideArchive(db,()=>rev);
  const old=a.recordedRides(),write=a.updateRideLabels('0',{name:'New'}),next=a.recordedRides();
  assert.equal((await old)[0].name,'Trip 0');
  await write;
  assert.equal((await next)[0].name,'New');
  const before=a.recordedRides();
  const imported=a.exclusiveRideEdit(async()=>{data.set('ride-summary-v1:0',JSON.stringify(row('0',{name:'Imported',status:'recording'})));});
  a.liveRecording('0',true);
  const after=a.recordedRides();
  assert.equal((await before)[0].name,'New');
  await imported;
  assert.equal((await after)[0].status,'recording');
  const read=a.recordedRides();
  a.liveRecording('0',false);
  const left=a.recordedRides();
  rev++;
  const latest=a.recordedRides();
  await Promise.all([read,left,latest]);
  assert.equal((await latest)[0].status,'interrupted');
  assert.equal(calls.index,7);
  const previous=a.recordedRides(),remove=a.deleteRecordedRide(row('0')),empty=a.recordedRides();
  await remove;
  assert.equal((await previous).length,1);
  assert.deepEqual(await empty,[]);
});
test('failed shared read releases its slot and cannot poison the next scan',async()=>{
  const {db}=fixture(),read=db.getItem;
  db.getItem=async()=>{throw new Error('test read');};
  const a=createRideArchive(db);
  const outcomes=await Promise.allSettled([a.recordedRides(),a.recordedRides()]);
  assert.deepEqual(outcomes.map(x=>x.status),['rejected','rejected']);
  db.getItem=read;
  assert.equal((await a.recordedRides()).length,1);
});
test('active checkpoints notify backup but spare completed history consumers',async()=>{
  const {db}=fixture();
  const a=createRideArchive(db);
  let all=0,results=0;
  a.subscribeRides(()=>all++);
  const stop=a.subscribeRideResults(()=>results++);
  a.liveRecording('0',true);
  await a.persistRide(row('0',{status:'recording'}),[{index:0,samples}]);
  assert.deepEqual([all,results],[1,0]);
  await a.persistRide(row('0'),[]);
  await a.saveBatteryUsage('0',5);
  await a.updateRideLabels('0',{endLabel:'School'});
  await a.deleteRecordedRide(row('0'));
  assert.deepEqual([all,results],[5,4]);
  stop();
  await a.deleteRecordedRide(row('0'));
  assert.equal(results,4);
});
test('the pace window matches a complete scan even with gaps and different vehicles',async()=>{
  const rides=Array.from({length:600},(_,i)=>row(String(i),{
    vehicle:{...vehicle,id:i%3===0?'other':vehicle.id,ridingLimit:i%5===0?24.5:25},
    status:i%6===1?'interrupted':i%9===5?'arrived':'finished',
  }));
  function track(r:RecordedRide){
    return +r.id%7===0?samples.map(s=>({...s,fix:{...s.fix,accuracy:80}})):samples;
  }
  const expected=rides.map(r=>measuredPace(r,track(r))).filter((r):r is RidePace=>!!r);
  const reads:string[]=[];
  const cache=new WeakMap<RecordedRide,RidePace|null>();
  const run=()=>readPaceWindow(rides,vehicle.id,25,async r=>{reads.push(r.id);return track(r);},cache,()=>false);
  const actual=await run();
  assert.deepEqual(learnedPace(actual,vehicle),learnedPace(expected,vehicle));
  assert.equal(actual.length,20);
  assert.equal(actual.at(-1)?.id,reads.at(-1));
  assert.ok(reads.length<30);
  const count=reads.length;
  assert.deepEqual(await run(),actual);
  assert.equal(reads.length,count);
  const garage=[createVehicle('ebike','other'),vehicle,sharingVehicle];
  const sorted=[...garage].sort((a,b)=>a===sharingVehicle?-1:b===sharingVehicle?1:vehicleUsage(rides,b.id).rides-vehicleUsage(rides,a.id).rides);
  assert.deepEqual(sortVehicles(garage,rides),sorted);
});
test('pace loading skips transient failures and stops when its vehicle changes',async()=>{
  let reads=0;
  const rows=[row('a'),row('b'),row('c')],cache=new WeakMap<RecordedRide,RidePace|null>();
  const read=async()=>{if(++reads===1)throw new Error('failed');return reads===2?[]:samples;};
  const partial=await readPaceWindow(rows,vehicle.id,25,read,cache,()=>false);
  assert.deepEqual(partial.map(p=>p.id),['c']);
  assert.deepEqual(await readPaceWindow(rows,vehicle.id,25,read,cache,()=>reads>=4),[]);
  assert.equal(reads,4);
  assert.equal((await readPaceWindow(rows,vehicle.id,25,read,cache,()=>false)).length,3);
  assert.equal(reads,6);
});

test('overview, history and recovered battery share one full read, transfers always refresh',async()=>{
  const {db,calls}=fixture(305);
  let epoch=0;
  const archive=createRideArchive(db,()=>epoch);
  const copies=await archive.presentationRides();
  copies.splice(2);
  assert.equal((await archive.presentationRides()).length,305);
  assert.deepEqual(calls,{index:1,batches:7});
  await archive.recordedRides();
  assert.equal(calls.index,2);
  epoch++;
  await archive.presentationRides();
  assert.equal(calls.index,3);
  archive.invalidateRideView();
  await Promise.all([archive.presentationRides(),archive.presentationRides()]);
  assert.equal(calls.index,4);
  const edit=archive.updateRideLabels('0',{name:'Park'});
  assert.equal((await archive.presentationRides())[0].name,'Park');
  await edit;
  await archive.deleteRecordedRide(row('0'));
  assert.equal((await archive.presentationRides()).length,304);
});

test('an interrupted, stale or partial scan cannot seed the next tab',async()=>{
  const {db,calls,data}=fixture(2);
  const a=createRideArchive(db);
  const previous=a.presentationRides();
  a.invalidateRideView();
  await previous;
  data.delete('ride-summary-v1:1');
  assert.equal((await a.presentationRides()).length,1);
  data.set('ride-summary-v1:1',JSON.stringify(row('1',{status:'recording'})));
  a.liveRecording('1',true);
  assert.equal((await a.presentationRides())[1].status,'recording');
  a.liveRecording('1',false);
  assert.equal((await a.presentationRides())[1].status,'interrupted');
  assert.equal(calls.index,4);
});

test('battery recovery uses newest real vehicle reading without displacing fresher values',()=>{
  const reported=(percent:number,endAt:number,simulated=false)=>row('ride',{
    bluetooth:{schema:1,pluginId:'meter',simulated,endAt,endBattery:percent,
    chargedOrInconsistent:false,interrupted:false,interruptions:0},
  });
  const values=new Map<string,LastBattery>();
  const rides=[row('old'),reported(NaN,100),reported(120,500),reported(90,NaN),
    reported(85,800,true),reported(15,100000000),reported(0,600),reported(1,450)];
  assert.equal(restoreReportedBatteries(values,rides,1000),true);
  assert.deepEqual(values.get(vehicle.id),{percent:0,timestamp:600,source:'vehicle'});
  values.set(vehicle.id,{percent:90,timestamp:900,source:'manual'});
  assert.equal(restoreReportedBatteries(values,rides,1000),false);
  assert.equal(values.get(vehicle.id)?.percent,90);
});

test('new rides retain the measured ETA calculation, including a rejected GPS track',async()=>{
  const {db}=fixture(0),a=createRideArchive(db);
  await a.persistRide(row('commute'),[{index:0,samples}]);
  await a.persistRide(row('poor'),[{index:0,samples:samples.map(s=>({...s,fix:{...s.fix,accuracy:999}}))}]);
  const rows=await createRideArchive(db).recordedRides();
  assert.equal(rows[0].etaPaceV1,null);
  let reads=0;
  const results=await readPaceWindow(rows,vehicle.id,25,async()=>{reads++;return [];},new WeakMap(),()=>false);
  assert.equal(reads,0);
  assert.deepEqual(results,[measuredPace(rows[1],samples)]);
});

test('legacy pace reader uses four blocks at most, in order, and skips cancelled and partial records',async()=>{
  const {db,data}=fixture(0);
  const ride=row('legacy',{chunks:samples.length});
  for(const [i,s] of samples.entries())data.set('ride-samples-v1:legacy:'+i,JSON.stringify([s]));
  const pages:number[]=[];
  const a=createRideArchive({...db,async multiGet(keys){pages.push(keys.length);return [...await db.multiGet(keys)].reverse();}});
  assert.deepEqual(await a.readArchivedPace(ride,()=>false),measuredPace(ride,samples));
  assert.deepEqual(pages,[4,4,3]);
  assert.equal(await a.readArchivedPace(ride,()=>pages.length===4),undefined);
  assert.equal(pages.length,4);
  assert.equal(await a.readArchivedPace({...ride,samples:500},()=>false),undefined);
  data.set('ride-samples-v1:legacy:5','{}');
  assert.equal(await a.readArchivedPace(ride,()=>false),undefined);
  data.delete('ride-samples-v1:legacy:5');
  assert.equal(await a.readArchivedPace(ride,()=>false),undefined);
  assert.deepEqual(data.get('ride-history-ids-v1'),'[]');
});

test('discard an imported ETA hint for a different ride, cap or impossible measurement',async()=>{
  const journey=row('legacy'),valid=measuredPace(journey,samples)!;
  let reads=0;
  for(const patch of [{id:'wrong'},{vehicleId:'wrong'},{cap:55},{meters:5},{seconds:0},{seconds:10000},{meters:999999},{meters:NaN}]){
    const rows=[{...journey,etaPaceV1:{...valid,...patch}}];
    assert.deepEqual(await readPaceWindow(rows,vehicle.id,25,async()=>{reads++;return valid;},new WeakMap(),()=>false),[valid]);
  }
  assert.equal(reads,8);
});

test('optional history work waits for a paint and stops on a vehicle change',async()=>{
  let frame=()=>{},idle=()=>{},count=0,stopped=0;
  const browser={requestAnimationFrame(fn:()=>void){frame=fn;return 5;},cancelAnimationFrame(id:number){assert.equal(id,5);}};
  const native={...browser,requestIdleCallback(fn:()=>void,{timeout}:{timeout:number}){assert.equal(timeout,350);idle=fn;return 8;},
    cancelIdleCallback(id:number){assert.equal(id,8);stopped++;}};
  const first=afterFirstPaint(()=>count++,native);
  first();frame();idle();
  assert.equal(count,0);
  const next=afterFirstPaint(()=>count++,native);
  frame();
  assert.equal(count,0);
  next();idle();
  assert.equal(count,0);
  assert.equal(stopped,1);
  afterFirstPaint(()=>count++,native);frame();idle();
  assert.equal(count,1);
  const cancel=afterFirstPaint(()=>count++,browser);frame();cancel();
  afterFirstPaint(()=>count++,browser);frame();
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(count,2);
});

test('a second launch reuses twenty legacy paces without mutating or exporting history',async()=>{
  const {db,data,calls}=fixture(25);
  const rides=Array.from({length:25},(_,i)=>row(String(i)));
  const before=[...data];
  let reads=0;
  const read=async(r:RecordedRide)=>{reads++;return measuredPace(r,samples);};
  const get=(rows:RecordedRide[])=>readLocalPaces(db,rows,vehicle.id,25,read,()=>false);
  const first=await get(rides);
  assert.equal(first.length,20);
  assert.equal(reads,20);
  assert.deepEqual(await get(structuredClone(rides)),first);
  assert.equal(reads,20);
  assert.equal(calls.batches,2);
  assert.deepEqual([...data].filter(([key])=>transferableKey(key)),before);
  assert.doesNotMatch(data.get(paceWindowKey)!,/Trip|coordinate|fix|preview|Label/);
  const saved=rides.map((r)=>({...r,etaPaceV1:measuredPace(r,samples)}));
  assert.deepEqual(await get(saved),first);
  assert.equal(calls.batches,2);
  await get([row('0',{meters:401})]);
  assert.equal(reads,21);
  const pending=data.get(paceWindowKey)!;
  await createRideArchive(db).deleteRecordedRide(rides[0]);
  assert.ok(data.get(paceSourceKey));
  assert.ok(!data.get(paceWindowKey));
  // An old reader can finish late, after a deletion or an archive replacement.
  data.set(paceWindowKey,pending);
  await get(rides);
  assert.equal(reads,41);
  const store={...db,getAllKeys:async()=>[...data.keys()]};
  const version=data.get(paceSourceKey);
  await commitDataEntries(store,[['places-v1','[]']],key=>key==='places-v1');
  assert.equal(data.get(paceSourceKey),version);
  await commitDataEntries(store,[['ride-samples-v1:1:0','[]']],key=>key==='ride-samples-v1:1:0');
  assert.notEqual(data.get(paceSourceKey),version);
  await get(rides);
  assert.equal(reads,61);
  await assert.rejects(commitDataEntries(store,[[paceWindowKey,'fake']]),/Invalid backup/);
});

test('legacy pace reuse rejects broken values and never retains partial reads',async()=>{
  const {data,db}=fixture();
  const ride=row('0'),pace=measuredPace(ride,samples)!;
  let reads=0;
  const read=async()=>{reads++;return pace;};
  const get=()=>readLocalPaces(db,[ride],vehicle.id,25,read,()=>false);
  await readLocalPaces(db,[ride],vehicle.id,25,async()=>undefined,()=>false);
  assert.equal(data.has(paceWindowKey),false);
  for(const junk of ['{','[null]', 'x'.repeat(70000)]){
    data.set(paceWindowKey,junk);
    assert.deepEqual(await get(),[pace]);
  }
  assert.equal(reads,3);
  data.set(paceWindowKey,data.get(paceWindowKey)!.replace(String(pace.seconds)+']','-2]'));
  assert.deepEqual(await get(),[pace]);
  assert.equal(reads,4);
  const broken={...db,multiGet:async()=>{throw Error('offline');},setItem:async()=>{throw Error('full');}};
  assert.deepEqual(await readLocalPaces(broken,[ride],vehicle.id,25,read,()=>false),[pace]);
  data.delete(paceWindowKey);
  assert.deepEqual(await readLocalPaces({...db,setItem:broken.setItem},[ride],vehicle.id,25,read,()=>false),[pace]);
  assert.equal(data.has(paceWindowKey),false);
  let stop=false;
  await readLocalPaces(db,[ride],vehicle.id,25,async()=>{stop=true;return pace;},()=>stop);
  assert.equal(data.has(paceWindowKey),false);
  await readLocalPaces(db,[ride],vehicle.id,25,async()=>null,()=>false);
  assert.deepEqual(await get(),[]);
  assert.equal(reads,6);
});

test('a failed sample replacement restores existing local estimates and their generation',async()=>{
  const {db,data}=fixture();
  data.set(paceSourceKey,'before');
  data.set(paceWindowKey,'previous');
  data.set('ride-samples-v1:0:0','original');
  const before=new Map(data);
  let interrupted=false;
  const store={...db,getAllKeys:async()=>[...data.keys()],async multiSet(rows:[string,string][]){
    await db.multiSet(rows);
    if(!interrupted){interrupted=true;throw Error('interrupted');}
  }};
  await assert.rejects(commitDataEntries(store,[['ride-samples-v1:0:0','new']],key=>key==='ride-samples-v1:0:0'),/interrupted/);
  assert.deepEqual(data,before);
});

test('cold launch waits until planning before reading old chunks, then reuses a complete pace window',async()=>{
  const {db,data,calls}=fixture(25);
  const rides=Array.from({length:25},(_,i)=>row(String(i)));
  const before=[...data];
  const cold=(rows:RecordedRide[])=>readLocalPaces(db,rows,vehicle.id,25,null,()=>false);
  assert.deepEqual(await cold(rides),[]);
  assert.equal(calls.batches,1);
  assert.deepEqual([...data],before);
  let reads=0;
  const read=async(r:RecordedRide)=>{reads++;return measuredPace(r,samples);};
  const get=(rows:RecordedRide[])=>readLocalPaces(db,rows,vehicle.id,25,read,()=>false);
  const partial=await get(rides.slice(0,4));
  assert.equal(partial.length,4);
  assert.deepEqual(await cold(rides),[],'no partial ETA from just the older cached subset');
  assert.equal(reads,4);
  const complete=await get(rides);
  assert.equal(reads,20);
  assert.equal(complete.length,20);
  assert.deepEqual(await cold(rides),complete);
  const newRides=rides.map(r=>({...r,etaPaceV1:measuredPace(r,samples)}));
  const baseline=calls.batches;
  assert.deepEqual(await cold(newRides),complete);
  assert.equal(calls.batches,baseline);
  assert.deepEqual(learnedPace(complete,vehicle),learnedPace((await cold(newRides)),vehicle));
  assert.deepEqual(await cold([row('0',{meters:401}),...newRides]),[]);
  assert.equal(reads,20);
});

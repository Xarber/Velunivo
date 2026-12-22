// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {archiveEntity,archiveStorageKey,applyAccountArchive,projectAccountArchive,type AccountArchive} from '../src/core/accountArchive';
import {reconcileAccountData,retryAccountConflict,type Revisioned} from '../src/core/accountReconcile';
import {automaticMerge,type AutomaticEnvelope} from '../src/core/automaticSync';
import {canonicalJson} from '../src/core/canonicalJson';
import {commitDataEntries} from '../src/core/dataStorage';
import {defaultGarage} from '../src/core/vehicles';
import {defaultNavigationOptions} from '../src/core/types';
import {defaultBluetoothPreferences} from '../src/bluetooth/preferences';
import type {RecordedRide} from '../src/core/recordings';

const wait=async()=>{};
function phone(id:string):AutomaticEnvelope{
  const summary:RecordedRide={id,name:id,startedAt:1250,endedAt:5000,status:'finished',vehicle:defaultGarage.vehicles[0],
    startLabel:'Start',endLabel:'Finish',samples:0,chunks:0,meters:0,preview:[]};
  return {format:'velunivo-device-sync',schema:1,revisions:{['ride:'+id]:{modifiedAt:5000,hash:id.repeat(64)}},
    backup:{format:'velunivo',schema:1,garage:structuredClone(defaultGarage),createdAt:5000,
      language:'system',bluetooth:defaultBluetoothPreferences,navigation:defaultNavigationOptions,
      places:[],routes:[],rides:[{summary,samples:[]}]}};
}

test('two simultaneous rides coalesce after a conflicting create, then neither device reuploads or duplicates them',async()=>{
  const clients=[phone('a'),phone('b')];
  let shared:Revisioned<AccountArchive>|null=null;
  let writes=0,conflicts=0;
  const sync=(client:number)=>reconcileAccountData<AccountArchive>({
    allowed:async()=>true,
    read:async()=>shared,
    local:async()=>projectAccountArchive(clients[client],'recorded-rides'),
    equal:async(a,b)=>canonicalJson(a)===canonicalJson(b),
    merge:async(remote)=>{
      const local=clients[client];
      clients[client]=automaticMerge(local,applyAccountArchive(local,remote,'recorded-rides'));
      return projectAccountArchive(clients[client],'recorded-rides');
    },
    write:async(revision,data)=>{
      if((shared?.revision??0)!==revision){conflicts++;throw new Error('409');}
      writes++;
      shared={revision:revision+1,data};
      return shared;
    },
  },wait);
  await Promise.all([sync(0),sync(1)]);
  assert.equal(conflicts,1);
  await Promise.all([sync(0),sync(1)]);
  assert.equal(writes,2);
  for(const client of clients){
    assert.deepEqual(client.backup.rides.map(r=>r.summary.id).sort(),['a','b']);
    assert.equal(client.revisions['ride:a'].modifiedAt,5000);
    assert.equal(client.revisions['ride:b'].modifiedAt,5000);
  }
  clients[0].backup.rides=clients[0].backup.rides.filter(r=>r.summary.id!=='b');
  clients[0].revisions['ride:b']={deleted:true,modifiedAt:7000,hash:'0'.repeat(64)};
  await sync(0);await sync(1);await sync(0);
  assert.deepEqual(clients[1].backup.rides.map(r=>r.summary.id),['a']);
  assert.equal(writes,3);
});

test('retry a changed archive pointer, reject broken revisions, and propagate persistent failure',async()=>{
  let reads=0;
  const io={read:async()=>{if(!reads++)throw new Error('409');return {revision:3,data:1};},
    allowed:async()=>true,local:async()=>1,equal:async(a:number,b:number)=>a===b,
    merge:async()=>1,write:async()=>{throw new Error('unexpected write');}};
  assert.deepEqual(await reconcileAccountData(io,wait),{revision:3,data:1});
  assert.equal(reads,2);
  await assert.rejects(reconcileAccountData({...io,read:async()=>({revision:0,data:5})},wait),/502/);
  await assert.rejects(reconcileAccountData({...io,read:async()=>null,write:async()=>({revision:0})},wait),/502/);
  let attempts=0;
  await assert.rejects(retryAccountConflict(async()=>{attempts++;throw new Error('412');},wait),/412/);
  assert.equal(attempts,4);
  await assert.rejects(retryAccountConflict(async()=>{attempts++;throw new Error('401');},wait),/401/);
  assert.equal(attempts,5);
});

test('an opt-out between network and local work cancels merge and upload',async()=>{
  let enabled=true;
  const result=await reconcileAccountData({
    allowed:async()=>enabled,read:async()=>{enabled=false;return {revision:1,data:3};},
    local:async()=>2,equal:async()=>false,
    merge:async()=>{throw new Error('unexpected merge');},write:async()=>{throw new Error('unexpected upload');},
  },wait);
  assert.equal(result,undefined);
});

test('category-local storage commits cannot write, remove or mark unrelated rides as deleted',async()=>{
  const data=new Map([['places-v1','old'],['ride-history-ids-v1','rides'],['vehicles-v1','garage']]);
  const storage={
    getAllKeys:async()=>[...data.keys()],
    multiGet:async(keys:string[])=>keys.map(k=>[k,data.get(k)??null] as const),
    multiSet:async(entries:[string,string][])=>{for(const [k,v] of entries)data.set(k,v);},
    multiRemove:async(keys:string[])=>{for(const k of keys)data.delete(k);},
  };
  const places=(k:string)=>archiveStorageKey('saved-places',k);
  await commitDataEntries(storage,[['places-v1','new']],places);
  await assert.rejects(commitDataEntries(storage,[['vehicles-v1','wrong']],places));
  await assert.rejects(commitDataEntries(storage,[['places-v1','wrong']],places,async()=>{throw new Error('423');}));
  assert.deepEqual([...data.values()],['new','rides','garage']);
  assert(archiveEntity('recorded-rides','ride:abc'));
  assert(!archiveEntity('vehicles','ride:abc'));
  assert(!archiveEntity('settings','vehicle:abc'));
  assert(archiveEntity(undefined,'place:abc'));
});

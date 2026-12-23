// SPDX-License-Identifier: AGPL-3.0-only
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex,utf8ToBytes} from '@noble/hashes/utils.js';
import {rideKey} from '../../server/shared/rideIndex';
import {commitDataEntries,type DataStorage} from './dataStorage';
import {revisionKey,rideCacheKey} from './rideCatalog';
import type {RecordedRide} from './recordings';

type Store=DataStorage & {getItem:(key:string)=>Promise<string|null>};
export type IncompleteRide={
  id:string;name?:string;startedAt?:number;bytes:number;fingerprint:string;
  reason:'summary'|'missing'|'truncated'|'unreadable';
};
const idsKey='ride-history-ids-v1',editsKey='sync-entity-edits-v1';
const summary=(id:string)=>'ride-summary-v1:'+id;
const parts=(id:string)=>'ride-samples-v1:'+id+':';
async function readIds(storage:Store){
  const ids:unknown=JSON.parse(await storage.getItem(idsKey)??'[]');
  if(!Array.isArray(ids)||!ids.every(rideKey)||new Set(ids).size!==ids.length)throw Error('invalid-index');
  return ids as string[];
}
function decode(raw:string|null){
  try{return raw===null?null:JSON.parse(raw);}catch{return null;}
}

/** Offer removal only for physical gaps or unreadable local storage. Neither a
 * remote rejection nor an unsupported legacy metadata field proves data loss. */
async function inspect(storage:Store,id:string,keys:string[],guard:()=>void,verify=false):Promise<IncompleteRide|undefined>{
  guard();
  const raw=await storage.getItem(summary(id));
  const row=decode(raw) as RecordedRide|null;
  if(row?.status==='recording'||(row?.id!=null&&row.id!==id))return;
  let reason:IncompleteRide['reason']|undefined;
  if(!row||typeof row!=='object')reason='summary';
  else if(!Number.isSafeInteger(row.samples)||row.samples<0||!Number.isInteger(row.chunks)||row.chunks<0||row.chunks>10000)return;
  else if(keys.length<row.chunks||keys.slice(0,row.chunks).some((key,n)=>key!==parts(id)+n))reason='missing';
  let count=0,bytes=raw?utf8ToBytes(raw).length:0;
  // Read only a few chunks at a time, independently of total library size.
  const hash=verify?sha256.create().update(utf8ToBytes(JSON.stringify([id,raw]))):undefined;
  for(let i=0;i<keys.length;i+=8){
    guard();
    const batch=keys.slice(i,i+8),values=new Map(await storage.multiGet(batch));
    for(const key of batch){
      const value=values.get(key);
      if(value==null)throw Error('changed');
      if(hash){
        const data=utf8ToBytes(value);
        bytes+=data.length;
        hash.update(utf8ToBytes(key+'#'+data.length+':')).update(data);
      }
      if(reason||!row||Number(key.slice(parts(id).length))>=row.chunks)continue;
      const samples=decode(value);
      if(!Array.isArray(samples))reason='unreadable';
      else count+=samples.length;
    }
  }
  if(!reason&&row&&count<row.samples)reason='truncated';
  if(!reason)return;
  // Healthy rides never need the extra hash pass.
  if(!hash)return inspect(storage,id,keys,guard,true);
  return {id,bytes,reason,fingerprint:bytesToHex(hash.digest()),
    name:typeof row?.name==='string'?row.name.slice(0,120):undefined,
    startedAt:Number.isFinite(row?.startedAt)?row?.startedAt:undefined};
}
function groupKeys(keys:readonly string[]){
  const groups=new Map<string,string[]>();
  for(const key of keys){
    const match=/^ride-samples-v1:([a-zA-Z0-9._-]{1,160}):(0|[1-9]\d*)$/.exec(key);
    if(!match)continue;
    const entries=groups.get(match[1])??[];
    entries.push(key);groups.set(match[1],entries);
  }
  for(const entries of groups.values())entries.sort((a,b)=>a.length-b.length||(a<b?-1:a>b?1:0));
  return groups;
}
export async function inspectIncompleteRides(storage:Store,guard:()=>void,progress:(value:number)=>void){
  guard();
  const ids=await readIds(storage),groups=groupKeys(await storage.getAllKeys()),results:IncompleteRide[]=[];
  let tick=Date.now();
  for(const [index,id] of ids.entries()){
    const item=await inspect(storage,id,groups.get(id)??[],guard);
    if(item)results.push(item);
    if(Date.now()-tick>32){
      progress((index+1)/ids.length);
      await new Promise(resolve=>setTimeout(resolve,0));tick=Date.now();
    }
  }
  guard();progress(1);
  return results;
}

/** Must hold the sync, ride and entity-edit queues. Forget the revision and
 * its local edit in the same transaction so absence cannot become a deletion
 * on a peer. A complete copy on a different device can be restored by sync. */
export async function discardIncompleteRide(storage:Store,item:IncompleteRide,guard:()=>void){
  guard();
  const ids=await readIds(storage);
  if(!rideKey(item.id)||!ids.includes(item.id))throw Error('changed');
  const keys=groupKeys(await storage.getAllKeys()).get(item.id)??[];
  const confirmed=await inspect(storage,item.id,keys,guard,true);
  if(!confirmed||confirmed.fingerprint!==item.fingerprint)throw Error('changed');
  const next:[string,string][]=[[idsKey,JSON.stringify(ids.filter(id=>id!==item.id))]];
  for(const key of [revisionKey,editsKey,rideCacheKey]){
    const raw=await storage.getItem(key);
    if(raw===null)continue;
    const map=JSON.parse(raw);
    if(!map||Array.isArray(map)||typeof map!=='object')throw Error('invalid-clock');
    const entry='ride:'+item.id;
    if(Object.hasOwn(map,entry)){
      delete map[entry];next.push([key,JSON.stringify(map)]);
    }
  }
  const scope=new Set([summary(item.id),...keys,...next.map(([key])=>key)]);
  await commitDataEntries(storage,next,key=>scope.has(key),async()=>guard(),'cleanup');
  return confirmed.bytes;
}

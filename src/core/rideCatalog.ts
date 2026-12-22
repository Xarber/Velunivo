// SPDX-License-Identifier: AGPL-3.0-only
import {utf8ToBytes} from '@noble/hashes/utils.js';
import {rideHash,rideKey} from '../../server/shared/rideIndex';
import type {Revisions,ItemRevision} from './automaticSync';
import {canonicalJson} from './canonicalJson';
import {commitDataEntries,type DataStorage} from './dataStorage';
import type {BackupRide} from './dataTransfer';
import {portableRide} from './portableVehicleIds';
import {blockDigest,encodeRide} from './rideBlocks';
import type {LocalHistory} from './rideIndexSync';
import type {RecordedRide,RideSample} from './recordings';

export const revisionKey='automatic-sync-revisions-v1';
export const rideCacheKey='account-ride-cache-v2';
const idsKey='ride-history-ids-v1';
const summaryKey=(id:string)=>'ride-summary-v1:'+id;
const chunks=(id:string)=>'ride-samples-v1:'+id+':';
const signature=(summary:RecordedRide)=>blockDigest(utf8ToBytes(canonicalJson(summary)));
type Cache=Record<string,{signature:string;hash:string}>;
type Edit={modifiedAt:number;deleted?:boolean};
type CatalogIO={
  storage:DataStorage & {getItem:(key:string)=>Promise<string|null>};
  installation:string;
  edits:Record<string,Edit>;
  summaries:RecordedRide[];
  samples:(ride:RecordedRide)=>Promise<RideSample[]>;
  exclusive:<T>(fn:()=>Promise<T>)=>Promise<T>;
  validateRevisions:(revisions:Revisions)=>void;
  check:()=>void;
  beforeApply:()=>Promise<void>;
  onChange:()=>void;
};

/** Call inside the shared peer/account queue. A local revision clock survives
 * an account change, just as it does when the same edits arrive from a peer. */
export async function createRideCatalog(io:CatalogIO,progress:(part:number)=>void):Promise<LocalHistory>{
  const {storage,installation,check}=io;
  const getRevisions=async()=>{
    const revisions:Revisions=JSON.parse(await storage.getItem(revisionKey)??'{}');
    io.validateRevisions(revisions);
    return revisions;
  };
  const revisions=await getRevisions();
  const ids:string[]=JSON.parse(await storage.getItem(idsKey)??'[]');
  const current=new Map(io.summaries.map(r=>[r.id,r]));
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.length!==current.size||
    ids.some(id=>!rideKey(id)||!current.has(id)))throw new Error('409');
  const keys=new Set(await storage.getAllKeys());
  const entries=new Map<string,ItemRevision>();
  const cache:Cache={};
  let saved:Cache={};
  try{saved=JSON.parse(await storage.getItem(rideCacheKey)??'{}')??{};}catch{/* Recompute. */}
  async function read(id:string):Promise<BackupRide>{
    check();
    const summary=current.get(id);
    if(!summary||summary.status==='recording')throw new Error('409');
    const samples=await io.samples(summary);
    check();
    if(samples.length!==summary.samples)throw new Error('409');
    return portableRide({summary,samples},installation);
  }
  for(const [i,id] of ids.entries()){
    check();
    const summary=current.get(id)!;
    if(summary.status==='recording'||summary.chunks!==Math.ceil(summary.samples/100)||
       !keys.has(summaryKey(id)))throw new Error('409');
    for(let n=0;n<summary.chunks;n++)if(!keys.has(chunks(id)+n))throw new Error('409');
    const key='ride:'+id,previous=revisions[key],edit=io.edits[key];
    // Finalized samples are immutable. Replacements invalidate the cache at
    // import. Require both the summary fingerprint and the stored revision.
    const stamp=signature(summary),hit=saved[key];
    const hash=hit&&hit.signature===stamp&&rideHash(hit.hash)&&previous?.hash===hit.hash&&!previous.deleted
      ?hit.hash:(await encodeRide(await read(id))).hash;
    cache[key]={signature:stamp,hash};
    const intrinsic=summary.endedAt??summary.lastFixAt??summary.startedAt;
    const value=previous?.hash===hash&&!previous.deleted?previous:{
      hash,modifiedAt:Math.max(edit&&!edit.deleted?edit.modifiedAt:0,previous?.modifiedAt??0,intrinsic),
    };
    revisions[key]=value;
    entries.set(id,value);
    progress((i+1)/ids.length);
  }
  // Missing/corrupt storage by itself is never authority to delete a ride.
  for(const key of new Set([...Object.keys(revisions),...Object.keys(io.edits)])){
    if(!key.startsWith('ride:')||current.has(key.slice(5)))continue;
    const previous=revisions[key],edit=io.edits[key];
    if(edit?.deleted&&(!previous||edit.modifiedAt>=previous.modifiedAt)){
      revisions[key]={hash:'0'.repeat(64),modifiedAt:edit.modifiedAt,deleted:true};
    }
    if(revisions[key]?.deleted)entries.set(key.slice(5),revisions[key]);
  }
  io.validateRevisions(revisions);
  check();
  await storage.multiSet([[revisionKey,JSON.stringify(revisions)],[rideCacheKey,JSON.stringify(cache)]]);
  const apply:LocalHistory['apply']=(id,revision,portable)=>io.exclusive(async()=>{
    check();
    const key='ride:'+id;
    const latest=await getRevisions();
    const liveIds:string[]=JSON.parse(await storage.getItem(idsKey)??'[]');
    if(canonicalJson(latest[key])!==canonicalJson(revisions[key])||!Array.isArray(liveIds)||
       liveIds.length!==current.size||liveIds.some(id=>!current.has(id)))throw new Error('409');
    if(!!portable===!!revision.deleted||portable&&portable.summary.id!==id)throw new Error('422');
    const ride=portable&&portableRide(portable,installation,true);
    const next=liveIds.filter(v=>v!==id);
    const changes:[string,string][]=[];
    if(ride){
      const {summary,samples}=ride;
      const i=next.findIndex(v=>current.get(v)!.startedAt<=summary.startedAt);
      next.splice(i<0?next.length:i,0,id);
      changes.push([summaryKey(id),JSON.stringify(summary)]);
      for(let offset=0;offset<samples.length;offset+=100){
        changes.push([chunks(id)+offset/100,JSON.stringify(samples.slice(offset,offset+100))]);
      }
    }
    latest[key]=revision;
    changes.push([idsKey,JSON.stringify(next)],[revisionKey,JSON.stringify(latest)]);
    await commitDataEntries(storage,changes,k=>k===idsKey||k===revisionKey||k===summaryKey(id)||k.startsWith(chunks(id)),
      async()=>{await io.beforeApply();check();},true);
    if(ride)current.set(id,ride.summary);
    else current.delete(id);
    revisions[key]=revision;
    io.onChange();
  });
  return {entries,read,apply,check};
}

// SPDX-License-Identifier: AGPL-3.0-only
import {parseRideIndex,rideHash,rideKey,type RideEntry,type RideIndex} from '../../server/shared/rideIndex';
import type {AccountArchive} from './accountArchive';
import {retryAccountConflict,validRevision,type Revisioned} from './accountReconcile';
import {incomingRevisionWins,type ItemRevision} from './automaticSync';
import type {BackupRide} from './dataTransfer';
import {encodeRide,decodeRide} from './rideBlocks';

type RemoteHistory=Revisioned<RideIndex|AccountArchive|null>;
export type RideTransport={
  read():Promise<RemoteHistory>;
  blocks():Promise<string[]>;
  get(hash:string):Promise<Uint8Array>;
  put(hash:string,bytes:Uint8Array):Promise<void>;
  write(index:RideIndex,revision:number):Promise<{revision:number}>;
};
export type LocalHistory={
  incomplete?:ReadonlySet<string>;
  entries:Map<string,ItemRevision>;
  read(id:string):Promise<BackupRide>;
  apply(id:string,revision:ItemRevision,ride?:BackupRide):Promise<void>;
  check():void;
};

function revisionOf({hash,modifiedAt,deleted}:ItemRevision):Omit<RideEntry,'id'|'blocks'>{
  if(!rideHash(hash)||!Number.isFinite(modifiedAt)||modifiedAt<0||modifiedAt>Date.now()+300000||
    (deleted!==undefined&&typeof deleted!=='boolean'))throw new Error('422');
  return {hash,modifiedAt,...(deleted?{deleted:true}:{})};
}

async function unpack(data:RemoteHistory['data']){
  const entries=new Map<string,RideEntry>(),legacy=new Map<string,BackupRide>();
  if(data?.schema===2){
    for(const entry of parseRideIndex(data).items)entries.set(entry.id,entry);
  }else if(data!==null){
    if(data.schema!==1||data.category!=='recorded-rides'||!Array.isArray(data.value))throw new Error('422');
    for(const ride of data.value as BackupRide[]){
      const {id,startedAt,lastFixAt,endedAt}=ride.summary;
      if(!rideKey(id)||legacy.has(id))throw new Error('422');
      const rev=data.revisions?.['ride:'+id];
      const {hash}=await encodeRide(ride);
      if(rev&&(rev.deleted||rev.hash!==hash))throw new Error('502');
      entries.set(id,{id,...revisionOf(rev??{hash,modifiedAt:endedAt??lastFixAt??startedAt})});
      legacy.set(id,ride);
    }
    for(const [key,rev] of Object.entries(data.revisions??{})){
      const id=key.slice(5);
      if(!key.startsWith('ride:')||!rideKey(id))throw new Error('422');
      if(entries.has(id))continue;
      if(!rev.deleted)throw new Error('422');
      entries.set(id,{id,...revisionOf(rev),deleted:true});
    }
  }
  return {entries,legacy};
}

/** Merge with the same edit order as peer sync. Never retain all samples from
 * the library. Every block is checked before import and the account pointer
 * changes only after every required upload has succeeded. */
export async function syncIndexedRideHistory(io:RideTransport,
  snapshot:(progress:(part:number)=>void,attempt:number)=>Promise<LocalHistory>,
  guard:()=>Promise<void>,progress:(part:number)=>void=()=>{},
  useLegacy?:(data:AccountArchive|null)=>Promise<boolean>,
  onSkipped?:(count:number)=>void){
  let high=0;
  const report=(part:number)=>{if(part>high){high=part;progress(part);}};
  return retryAccountConflict(async attempt=>{
    await guard();
    const {revision,data}=await io.read();
    if(data===null?revision!==0:!validRevision(revision))throw new Error('502');
    const {entries,legacy}=await unpack(data);
    // Even a small library can be incomplete. Never use a whole-archive
    // replacement if any of the local recordings need protection.
    const local=await snapshot(f=>report(f*.25),attempt);
    if(!local.incomplete?.size&&data?.schema!==2&&await useLegacy?.(data))return;
    const complete=(value:number)=>{
      if(local.incomplete?.size)onSkipped?.(local.incomplete.size);
      report(1);
      return value;
    };
    if(local.incomplete?.size&&!local.entries.size&&[...entries.keys()].every(id=>local.incomplete!.has(id))){
      // No eligible data. In particular do not replace a missing index with
      // an empty one or treat this category as a completed transfer.
      await guard();
      local.check();
      return complete(0);
    }
    const ids=[...new Set([...local.entries.keys(),...entries.keys()])].sort();
    const result:RideIndex={schema:2,category:'recorded-rides',items:[]};
    let changed=data?.schema!==2,available:Set<string>|undefined;
    for(const [i,id] of ids.entries()){
      if(!rideKey(id))throw new Error('422');
      local.check();
      const left=local.entries.get(id),right=entries.get(id);
      const protectedId=local.incomplete?.has(id);
      const incoming=right&&incomingRevisionWins(left,right);
      const winner=revisionOf(incoming?right:left!);
      const part=(n:number)=>report(.25+.7*(i+n)/ids.length);
      const entry:RideEntry={id,hash:winner.hash,modifiedAt:winner.modifiedAt};
      let ride=legacy.get(id);
      if(incoming&&!protectedId){
        if(!winner.deleted&&!ride){
          let count=0;
          ride=await decodeRide(right,async hash=>{
            local.check();
            const bytes=await io.get(hash);
            part(++count/right.blocks!.length*.9);
            return bytes;
          });
        }
        local.check();
        await guard();
        await local.apply(id,winner,ride);
      }
      if(winner.deleted)entry.deleted=true;
      else if(right&&!right.deleted&&right.hash===winner.hash&&right.blocks)entry.blocks=right.blocks;
      else{
        if(!incoming)ride=await local.read(id);
        if(!ride||ride.summary.id!==id)throw new Error('409');
        available??=new Set(await io.blocks());
        let count=0;
        const encoded=await encodeRide(ride,async(hash,bytes)=>{
          local.check();
          if(!available!.has(hash)){
            await io.put(hash,bytes);
            available!.add(hash);
          }
          count++;
          part(count/(count+4));
        });
        if(encoded.hash!==winner.hash)throw new Error('409');
        entry.blocks=encoded.blocks;
      }
      changed ||= !right||incomingRevisionWins(right,winner);
      result.items.push(entry);
      part(1);
    }
    local.check();
    await guard();
    local.check();
    if(!changed)return complete(revision);
    const written=await io.write(parseRideIndex(result),revision);
    if(!validRevision(written.revision)||written.revision<=revision)throw new Error('502');
    local.check();
    return complete(written.revision);
  });
}

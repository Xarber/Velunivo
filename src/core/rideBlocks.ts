// SPDX-License-Identifier: AGPL-3.0-only
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex,utf8ToBytes,concatBytes} from '@noble/hashes/utils.js';
import {strFromU8} from 'fflate';
import {rideBlockBytes,type RideEntry} from '../../server/shared/rideIndex';
import {canonicalJson} from './canonicalJson';
import {validateBackupRide,type BackupRide} from './dataTransfer';

export const blockDigest=(bytes:Uint8Array)=>bytesToHex(sha256(bytes));
const maxRow=8*1024*1024;
const newline=Uint8Array.of(10);
const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

/** Stream up to 100 samples per line, then the summary. Files are fixed byte
 * slices, independent of character boundaries. Editing just a label leaves all
 * preceding full blocks intact. Hash the original canonical backup structure
 * independently so peer and account revision comparisons remain identical. */
export async function encodeRide(ride:BackupRide,send?:(hash:string,bytes:Uint8Array)=>Promise<void>){
  if(ride.summary?.status==='recording')throw new Error('409');
  validateBackupRide(ride,true);
  const {summary,samples}=ride,hash=sha256.create(),blocks:string[]=[];
  let buffer=send?new Uint8Array(rideBlockBytes):undefined,offset=0,start=Date.now();
  async function flush(){
    if(!send||!buffer||!offset)return;
    const bytes=buffer.subarray(0,offset),digest=blockDigest(bytes);
    if(blocks.length>=512)throw new Error('413');
    await send(digest,bytes);
    blocks.push(digest);
    offset=0;
    buffer=new Uint8Array(rideBlockBytes);
  }
  async function row(bytes:Uint8Array){
    if(bytes.length>maxRow)throw new Error('413');
    if(buffer){
      for(const piece of [bytes,newline]){
        let from=0;
        while(from<piece.length){
          const size=Math.min(buffer.length-offset,piece.length-from);
          buffer.set(piece.subarray(from,from+size),offset);
          from+=size;offset+=size;
          if(offset===buffer.length)await flush();
        }
      }
    }
    if(Date.now()-start>=8){await pause();start=Date.now();}
  }
  hash.update(utf8ToBytes('{"samples":['));
  for(let i=0;i<samples.length;i+=100){
    const bytes=utf8ToBytes(canonicalJson(samples.slice(i,i+100)));
    if(i)hash.update(Uint8Array.of(44));
    hash.update(bytes.subarray(1,bytes.length-1));
    await row(bytes);
  }
  const last=utf8ToBytes(canonicalJson(summary));
  hash.update(utf8ToBytes('],"summary":')).update(last).update(Uint8Array.of(125));
  await row(last);
  await flush();
  return {hash:bytesToHex(hash.digest()),blocks};
}

export async function decodeRide(entry:RideEntry,read:(digest:string)=>Promise<Uint8Array>):Promise<BackupRide>{
  const samples:BackupRide['samples']=[];
  let summary:BackupRide['summary']|undefined,tail:Uint8Array=new Uint8Array(0);
  for(const hash of entry.blocks??[]){
    const bytes=await read(hash);
    if(!bytes.length||bytes.length>rideBlockBytes||blockDigest(bytes)!==hash)throw new Error('502');
    const data=tail.length?concatBytes(tail,bytes):bytes;
    let start=0;
    for(let i=data.indexOf(10);i!==-1;i=data.indexOf(10,start)){
      if(summary||i-start>maxRow||start===i)throw new Error('422');
      const value=JSON.parse(strFromU8(data.subarray(start,i)));
      if(Array.isArray(value)){
        if(!value.length||value.length>100||samples.length+value.length>500000)throw new Error('422');
        samples.push(...value);
      }else{
        if(!value||typeof value!=='object')throw new Error('422');
        summary=value;
      }
      start=i+1;
    }
    tail=data.slice(start);
    if(tail.length>maxRow)throw new Error('413');
  }
  if(!summary||tail.length||summary.id!==entry.id||summary.status==='recording')throw new Error('422');
  const ride={summary,samples};
  if((await encodeRide(ride)).hash!==entry.hash)throw new Error('502');
  return ride;
}

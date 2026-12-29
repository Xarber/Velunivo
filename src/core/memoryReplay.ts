// SPDX-License-Identifier: AGPL-3.0-only
import type {MemoryLocation,MemoryMedia,RideMemory} from './memories';
import {validCoordinate} from '../sharing/model';

type ChunkReader=(keys:string[])=>Promise<readonly (readonly [string,string|null])[]>;
/** Read only this memory, in bounded requests. Missed points do not fabricate
 * locations or hide intact riders, and the original files remain untouched. */
export async function readMemoryPoints(memory:RideMemory,read:ChunkReader,current:()=>boolean) {
  const points:MemoryLocation[]=[];
  const ids=new Set(memory.riders.map(r=>r.id));
  let incomplete=false;
  for(let offset=0;offset<memory.locationChunks;offset+=32){
    if(!current())return null;
    const keys=Array.from({length:Math.min(32,memory.locationChunks-offset)},(_,i)=>
      'memory-locations-v1:'+memory.id+':'+(offset+i));
    const chunks=await read(keys);
    if(!current())return null;
    if(chunks.length!==keys.length)incomplete=true;
    for(const [,raw] of chunks){
      let items;
      try{items=raw&&JSON.parse(raw);}catch{incomplete=true;continue;}
      if(!Array.isArray(items)){incomplete=true;continue;}
      for(const point of items){
        if(!point||!ids.has(point.riderId)||!Number.isFinite(point.at)||!validCoordinate(point.coordinate)){
          incomplete=true;continue;
        }
        points.push(point);
      }
    }
  }
  return {points,incomplete:incomplete||points.length<memory.locations};
}

/** One absolute clock for all consented tracks. Files remain separate and editable. */
export function memoryTimeline(memory:RideMemory,locations:readonly MemoryLocation[]){
  const start=memory.startedAt;
  let end=Number.isFinite(memory.endedAt)?Math.max(start,memory.endedAt!):start;
  const tracks=memory.riders.map(rider=>({rider,locations:[] as MemoryLocation[],media:[] as MemoryMedia[]}));
  const index=new Map(tracks.map(track=>[track.rider.id,track]));
  for(const point of locations){
    const track=index.get(point.riderId);
    if(!track||!Number.isFinite(point.at))continue;
    track.locations.push(point);
    end=Math.max(end,point.at);
  }
  for(const clip of memory.media){
    const track=index.get(clip.riderId);
    if(!track||clip.bytes<=0||!Number.isFinite(clip.startedAt))continue;
    if(clip.endedAt!==undefined&&(!Number.isFinite(clip.endedAt)||clip.endedAt<clip.startedAt))continue;
    track.media.push(clip);
    end=Math.max(end,clip.endedAt??clip.startedAt);
  }
  for(const track of tracks){
    track.locations.sort((a,b)=>a.at-b.at);
    track.media.sort((a,b)=>a.startedAt-b.startedAt);
  }
  return {start,duration:end-start,tracks};
}

export function memoryLocationAt(points:readonly MemoryLocation[],at:number){
  let low=0,high=points.length-1,found=-1;
  while(low<=high){
    const mid=(low+high)>>>1;
    if(points[mid].at<=at){found=mid;low=mid+1;}else high=mid-1;
  }
  return found<0?undefined:points[found];
}
export function memoryMediaAt(media:readonly MemoryMedia[],at:number){
  return media.filter(m=>m.startedAt<=at&&(m.endedAt===undefined||at<m.endedAt));
}
export function mediaClock(media:MemoryMedia,at:number){return Math.max(0,(at-media.startedAt)/1000);}

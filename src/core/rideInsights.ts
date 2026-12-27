// SPDX-License-Identifier: AGPL-3.0-only
import type {RecordedRide} from './recordings';

export function contributesToInsights(r:RecordedRide):r is RecordedRide & {endedAt:number}{
  return (r.status==='finished'||r.status==='arrived') && r.samples>=2 &&
    Number.isFinite(r.meters) && r.meters>0 && Number.isFinite(r.startedAt) &&
    r.endedAt!==undefined && Number.isFinite(r.endedAt) && r.endedAt>r.startedAt;
}

export function hasRideInsights(rides:readonly RecordedRide[]){
  let count=0;
  for(const ride of rides)if(contributesToInsights(ride)&&++count===3)return true;
  return false;
}

export function rideInsights(rides:readonly RecordedRide[]) {
  const groups=new Map<string,{id:string;name:string;count:number;meters:number;seconds:number}>();
  let count=0,meters=0,seconds=0,longestMeters=0;
  for(const r of rides){
    if(!contributesToInsights(r))continue;
    const time=(r.endedAt-r.startedAt)/1000;
    count++;
    meters+=r.meters;
    seconds+=time;
    longestMeters=Math.max(longestMeters,r.meters);
    const id=r.vehicle.id;
    let group=groups.get(id);
    if(!group){
      group={id,name:r.vehicle.name,count:0,meters:0,seconds:0};
      groups.set(id,group);
    }
    group.count++;
    group.meters+=r.meters;
    group.seconds+=time;
  }
  if(count<3)return null;
  const vehicles=[...groups.values()].filter(v=>v.count>=3).map(v=>({
    id:v.id,name:v.name,count:v.count,typicalSpeedKmh:v.meters/v.seconds*3.6,
    averageMeters:v.meters/v.count,
  }));
  return {count,meters,seconds,averageMeters:meters/count,overallSpeedKmh:meters/seconds*3.6,longestMeters,vehicles};
}

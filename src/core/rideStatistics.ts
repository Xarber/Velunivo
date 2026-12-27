// SPDX-License-Identifier: AGPL-3.0-only
import type {RecordedRide} from './recordings';

export type StatsPeriod='all'|'month'|'year';

export function rideStatistics(rides:readonly RecordedRide[],period:StatsPeriod='all',now=Date.now()){
  const date=new Date(now);
  const since=period==='all'?0:new Date(date.getFullYear(),period==='month'?date.getMonth():0,1).getTime();
  const vehicles=new Map<string,{id:string;name:string;rides:number;meters:number}>();
  let count=0,seconds=0,meters=0,longest=0,bluetooth=0,timedMeters=0;
  for(const ride of rides){
    if(ride.status==='recording'||!Number.isFinite(ride.startedAt)||ride.startedAt<since||
       ride.startedAt>now||!Number.isFinite(ride.meters)||ride.meters<0)continue;
    count++;
    meters+=ride.meters;
    const end=ride.endedAt??ride.lastFixAt;
    if(end!==undefined&&Number.isFinite(end)&&end>ride.startedAt){
      seconds+=(end-ride.startedAt)/1000;
      timedMeters+=ride.meters;
    }
    longest=Math.max(longest,ride.meters);
    if(ride.bluetoothConnected||ride.bluetooth?.connected)bluetooth++;
    const id=ride.vehicle.id;
    const row=vehicles.get(id)??{id,name:ride.vehicle.name,rides:0,meters:0};
    row.rides++;
    row.meters+=ride.meters;
    vehicles.set(id,row);
  }
  return {count,meters,seconds,longest,averageKmh:seconds?timedMeters/seconds*3.6:null,
    bluetooth,vehicles:[...vehicles.values()].sort((a,b)=>b.meters-a.meters)};
}

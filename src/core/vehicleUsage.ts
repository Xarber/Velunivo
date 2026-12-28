import { Vehicle } from './types';
import { RecordedRide } from './recordings';
export function vehicleUsage(rides: readonly RecordedRide[], id: string) {
 const completed=rides.filter(r=>r.vehicle.id===id && r.status!=='recording' && r.meters>=15);
 return {rides:completed.length, meters:completed.reduce((sum,r)=>sum+r.meters,0)};
}
export function sortVehicles(vehicles: Vehicle[], rides: RecordedRide[]) {
 const counts=new Map<string,number>();
 for(const ride of rides){
  if(ride.status==='recording'||!(ride.meters>=15))continue;
  const id=ride.vehicle.id;
  counts.set(id,(counts.get(id)??0)+1);
 }
 return [...vehicles].sort((a,b)=>(a.id==='sharing-scooter')!==(b.id==='sharing-scooter')?(a.id==='sharing-scooter'?-1:1):(counts.get(b.id)||0)-(counts.get(a.id)||0));
}

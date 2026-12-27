// SPDX-License-Identifier: AGPL-3.0-only
import type {RecordedRide,RideSample} from './recordings';
import {BatteryCurveTrainer,type BatteryCurve} from './rideBatteryEstimate';
import {recentBatteryCharge,type LastBattery} from './lastBattery';

type Training={
  key:string;job:Promise<BatteryCurve|null>;readers:Set<AbortSignal>;
};

/** Garage and ride badges often appear together. Share only identical
 * archive snapshots. A badge leaving must not cancel another reader. */
export function createBatteryTraining(read:(ride:RecordedRide)=>Promise<RideSample[]>){
  const curves=new Map<string,Training>();
  const revisions=new WeakMap<RecordedRide,number>();
  let next=0;
  function revision(r:RecordedRide){
    if(!revisions.has(r))revisions.set(r,++next);
    return revisions.get(r);
  }
  return async function train(id:string,history:RecordedRide[],generation:number,signal:AbortSignal){
    if(id==='sharing-scooter'||signal.aborted)return null;
    const rides=history.filter(r=>r.vehicle.id===id&&r.batteryUsageSource==='bluetooth'&&r.status!=='recording')
      .sort((a,b)=>b.startedAt-a.startedAt).slice(0,30);
    const key=generation+':'+rides.map(revision).join(',');
    let current=curves.get(id);
    if(!current||current.key!==key){
      const trainer=new BatteryCurveTrainer(rides,{id});
      if(!trainer.ready){
        curves.delete(id);
        return null;
      }
      const readers=new Set<AbortSignal>();
      const hasReaders=()=>curves.get(id)?.key===key&&Array.from(readers).some(r=>!r.aborted);
      const job=Promise.resolve().then(async()=>{
        for(const ride of rides){
          if(!hasReaders())return null;
          if(ride.bluetooth?.simulated||ride.bluetooth?.chargedOrInconsistent)continue;
          const samples=await read(ride);
          if(!hasReaders())return null;
          trainer.add(ride,samples);
          await new Promise(resolve=>setTimeout(resolve,0));
        }
        return hasReaders()?trainer.finish():null;
      });
      current={key,job,readers};
      curves.set(id,current);
      if(curves.size>10)curves.delete(curves.keys().next().value!);
    }
    const {job,readers}=current;
    readers.add(signal);
    try{
      const data=await job;
      if(!data&&curves.get(id)===current)curves.delete(id);
      return signal.aborted?null:data;
    }catch(error){
      if(curves.get(id)===current)curves.delete(id);
      throw error;
    }finally{
      readers.delete(signal);
    }
  };
}

/** Assumed charge is for planning only, never for a live instrument. */
export function rememberedCharge(last:LastBattery|undefined,now:number){
  if(!last||last.timestamp>now+1000||!Number.isFinite(now))return null;
  const measured=last.measuredAt??last.timestamp;
  if(!Number.isFinite(measured)||measured>now+1000)return null;
  const charge=recentBatteryCharge(last,true,0,now);
  return charge.source==='last-reading'?charge.percent:null;
}

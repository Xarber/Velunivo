// SPDX-License-Identifier: AGPL-3.0-only
import type {AdvancedAnalytics,AnalyticsPoint} from './advancedTelemetry';
import type {RecordedRide} from './recordings';

export function trendPoint(r:RecordedRide,a:AdvancedAnalytics):AnalyticsPoint {
  const starts=a.benchmarks['20'];
  return {
    at:r.startedAt,coordinate:r.start??r.preview[0]??[0,0],
    speedCalibration:a.speedCalibration?.factor,
    accelerationBenchmark:starts?.length?starts.reduce((v,s)=>Math.min(v,s.seconds),Infinity):undefined,
    sustainedSpeed:a.sustained.length?a.sustained.reduce((v,s)=>Math.max(v,s.speedKmh),-Infinity):undefined,
    speedKmh:a.averageMovingKmh,vehicleKmh:a.maxVehicleKmh,voltage:a.meanVoltage,battery:a.batteryDrop,
    temperature:a.temperatureChange,netWh:a.electrical.coveredSeconds?a.electrical.netWh:undefined,
    efficiency:a.whPerKm,quality:a.quality.score,
    voltageSag:a.sag.length?a.sag.reduce((v,s)=>Math.max(v,s.drop),-Infinity):undefined,
    calibration:a.gpsOdometer?.factor,interruptions:a.quality.interruptions,
  };
}

/** A per-screen cache of small summaries, never sample arrays. The ride
 * archive gives edited summaries new identities. An import or configuration
 * change resets the whole reader in HistoricalTelemetry. */
export function createTrendReader(analyze:(ride:RecordedRide)=>Promise<AdvancedAnalytics>){
  const cache=new WeakMap<RecordedRide,AnalyticsPoint>();
  return async (rides:RecordedRide[],limit:number,progress:(value:number)=>void,cancelled:()=>boolean)=>{
    const page=rides.slice(0,limit);
    const count=page.reduce((n,ride)=>cache.has(ride)?n:n+1,0);
    const result:AnalyticsPoint[]=[];
    let finished=0;
    for(const ride of page){
      if(cancelled())return;
      let point=cache.get(ride);
      if(!point){
        const report=await analyze(ride);
        if(cancelled())return;
        point=trendPoint(ride,report);
        cache.set(ride,point);
        progress(++finished/count);
      }
      result.push(point);
    }
    return result.sort((a,b)=>a.at-b.at);
  };
}

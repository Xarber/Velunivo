// SPDX-License-Identifier: AGPL-3.0-only
import {TravelHeadingTracker} from './travelHeading';
import {bearing} from './rideView';
import type {RecordedRide,RideSample} from './recordings';
import type {BridgeSnapshot,Metric,Telemetry} from '../bluetooth/types';
import {MovementTracker} from './movement';
import {distance} from './geo';
import type {Fix} from './types';

export interface ReplayFrame {
  pathStep:'move'|'break'|'hold';
  compassHeading:number; travelHeading:number; at:number; fix:Fix|null;
  sample:RideSample; meters:number; telemetry:BridgeSnapshot;
}

/** One pass over ordered samples. Immutable frames share capability metadata,
 * without copying the complete list of metric names once per measurement. */
function frameBuilder(ride:RecordedRide) {
  const compassTracker=new TravelHeadingTracker(),travelTracker=new TravelHeadingTracker();
  const movement=new MovementTracker(),frames:ReplayFrame[]=[],keys=new Set<Metric>();
  const metrics:Metric[]=[];
  const capabilities={fields:metrics,commands:['readTelemetry'] as const,authentication:'Recorded data',
    limitations:['Historical readings, not a live Bluetooth connection']};
  let fix:Fix|null=null,previous:Fix|null=null,meters=0,fields:Telemetry={},pluginId:string|undefined;
  let headingAnchor:Fix|null=null,fallbackHeading=0;
  function append(sample:RideSample) {
    const tracked=sample.pathFix===undefined?movement.next(sample.fix):undefined;
    const point=sample.pathFix===undefined?tracked?.point:sample.pathFix;
    if(point){
      if(previous&&!(sample.breakBefore??tracked?.breakBefore))meters+=distance(previous.coordinate,point.coordinate);
      previous=point;
      fix={...sample.fix,coordinate:sample.displayCoordinate||point.coordinate};
    } else if(fix)fix={...sample.fix,coordinate:fix.coordinate};
    if(sample.bluetooth){
      if(pluginId!==sample.bluetooth.pluginId)fields={};
      pluginId=sample.bluetooth.pluginId;
      for(const key of Object.keys(sample.bluetooth.fields) as Metric[])keys.add(key);
      fields={...fields,...sample.bluetooth.fields};
    }
    if(fix&&headingAnchor&&distance(headingAnchor.coordinate,fix.coordinate)>5)
      fallbackHeading=bearing(headingAnchor.coordinate,fix.coordinate)??fallbackHeading;
    if(fix)headingAnchor=fix;
    const at=sample.fix.timestamp,fallback={heading:fallbackHeading,source:'GPS direction'};
    const compass=sample.compass||{heading:null,timestamp:0};
    frames.push({
      pathStep:!point?'hold':(sample.breakBefore??tracked?.breakBefore)?'break':'move',
      compassHeading:compassTracker.next(fix,compass,true,fallback,at).heading,
      travelHeading:travelTracker.next(fix,compass,false,fallback,at).heading,
      at:Math.max(0,at-ride.startedAt),fix,sample,meters,
      telemetry:{state:sample.bluetooth?.state||'disconnected',message:'Recorded telemetry · replay',
        vehicleId:ride.vehicle.id,pluginId,simulated:sample.bluetooth?.simulated,fields,extensions:{},capabilities},
    });
  }
  // The array is complete before any consumer receives a frame.
  return {append,finish(){metrics.push(...keys);return frames;}};
}

/** Preserve the archive. Common chronological recordings need no sort or second array. */
function ordered(samples:readonly RideSample[]) {
  for(let i=1;i<samples.length;i++){
    if(samples[i].fix.timestamp<samples[i-1].fix.timestamp)
      return [...samples].sort((a,b)=>a.fix.timestamp-b.fix.timestamp);
  }
  return samples;
}
export function replayFrames(ride:RecordedRide,samples:readonly RideSample[]){
  const builder=frameBuilder(ride);
  for(const sample of ordered(samples))builder.append(sample);
  return builder.finish();
}

/** Yield between batches on long rides so a back gesture can abandon the work. */
export async function prepareReplay(ride:RecordedRide,samples:readonly RideSample[],current:()=>boolean) {
  const builder=frameBuilder(ride),sequence=ordered(samples);
  for(let i=0;i<sequence.length;i++){
    if(i>0&&i%256===0)await new Promise<void>(resolve=>setTimeout(resolve,0));
    if(!current())return null;
    builder.append(sequence[i]);
  }
  return builder.finish();
}
export function replayFrameAt(frames:ReplayFrame[],elapsed:number){
  let low=0,high=frames.length-1,result=-1;
  while(low<=high){
    const mid=(low+high)>>>1;
    if(frames[mid].at<=elapsed){result=mid;low=mid+1;}else high=mid-1;
  }
  return result<0?undefined:frames[result];
}

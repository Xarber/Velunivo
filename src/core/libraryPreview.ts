// SPDX-License-Identifier: AGPL-3.0-only
import type {RideMemory} from './memories';
import type {RecordedRide} from './recordings';
import {validBatteryUsage} from './batteryLearning';

/** Imported reports may predate the feedback flag. Do not recover a value
 * the rider explicitly skipped, or expose hidden or simulated telemetry. */
export function libraryBattery(ride: Pick<RecordedRide,
  'batteryUsagePercent'|'batteryUsageSource'|'batteryFeedback'|'bluetooth'>,showBluetooth:boolean){
  const value=ride.batteryUsagePercent;
  if(value==null||!validBatteryUsage(value))return;
  if(ride.batteryFeedback==='skipped'||ride.batteryFeedback==='pending')return;
  if(ride.batteryUsageSource==='bluetooth'&&(!showBluetooth||ride.bluetooth?.simulated))return;
  if(ride.batteryUsageSource||ride.batteryFeedback==='answered')return value;
}

export const previewCount=3;
export const previewGap=12;

/** Avoid zero-width MapKit/MapLibre requests on first layout. Fit three
 * previews plus the optional final action when there is space. */
export function previewCardWidth(width:number,count:number,fontScale:number) {
  if(!Number.isFinite(width) || width<=0 || count<1)return 0;
  const items=Math.min(previewCount+1,count);
  const min=Math.round(217*Math.min(1.45,Math.max(1,fontScale)));
  const max=Math.min(348,Math.floor(width));
  if(items===1)return max;
  const fit=Math.floor((width-previewGap*(items-1))/items);
  if(fit>=min)return Math.min(max,fit);
  // A glimpse of the next item indicates sideways scrolling.
  const columns=Math.max(1,Math.floor((width-36)/(min+previewGap)));
  return Math.min(max,Math.max(min,Math.floor((width-36)/columns-previewGap)));
}

export function memoryTrack(memory:RideMemory,rides:RecordedRide[]) {
  // A sample must never borrow a real track on coinciding dates.
  if(memory.id.startsWith('sample-'))return memory.preview??[];
  const ride=rides.find(r=>r.preview.length>1 && r.startedAt<=(memory.endedAt??memory.startedAt)
    && (r.endedAt??r.lastFixAt??r.startedAt)>=memory.startedAt);
  return ride?.preview??memory.preview??[];
}

/** One reader per data source while focused. Bursts during a read queue
 * one final read. Do not publish a stale result after invalidation or blur. */
export function observeCollection<T>(
  read:()=>Promise<T>,subscribe:(notify:()=>void)=>()=>void,
  publish:(items:T)=>void,failed:()=>void,
){
  let active=true,reading=false,dirty=false;
  async function refresh(){
    if(!active)return;
    if(reading){dirty=true;return;}
    reading=true;
    do{
      dirty=false;
      try{
        const items=await read();
        if(active&&!dirty)publish(items);
      }catch{if(active&&!dirty)failed();}
    }while(active&&dirty);
    reading=false;
  }
  const stop=subscribe(refresh);
  void refresh();
  return ()=>{active=false;stop();};
}

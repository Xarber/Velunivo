// SPDX-License-Identifier: AGPL-3.0-only
import type { LocationObject } from 'expo-location';
import type { Position } from '../bluetooth/plugins/proximityPolicy';

// One in-memory fix from existing OS watchers only. Never requests a permission
// or starts a watcher. Route interpolation, replay and simulation don't feed it.
let latest:Position|undefined;
const listeners=new Set<()=>void>();
export function onVehiclePosition(listener:()=>void){
  listeners.add(listener);return ()=>{listeners.delete(listener);};
}
export function observeVehiclePosition(p:LocationObject,now=Date.now()){
  const {longitude:x,latitude:y,accuracy}=p.coords;
  if (p.mocked || !Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90||
      accuracy===null||!(accuracy>0&&accuracy<=50)||!(p.timestamp<=now && now-p.timestamp<=30000)) return;
  if(!latest||latest.timestamp>now||p.timestamp>latest.timestamp){
    latest={coordinate:[x,y],accuracy,timestamp:p.timestamp};
    for(const listener of listeners)listener();
  }
}

export function recentVehiclePosition(since:number,now=Date.now()){
  return latest && latest.timestamp>=since && latest.timestamp<=now && now-latest.timestamp<=30000 ? latest : undefined;
}
export function clearVehiclePosition(){latest=undefined;}

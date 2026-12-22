// SPDX-License-Identifier: AGPL-3.0-only
import type { LocationObject } from 'expo-location';
import type { Position } from '../bluetooth/plugins/proximityPolicy';

// One in-memory fix from existing OS watchers only. Never requests a permission
// or starts a watcher. Route interpolation, replay and simulation don't feed it.
let latest:Position|undefined;
let walkingSince=0,walkingAt=0;
export function recentWalking(since:number,now=Date.now()){
  return walkingSince>0&&walkingSince>=since&&walkingAt-walkingSince>=700&&
    walkingAt<=now&&now-walkingAt<=4500;
}
const listeners=new Set<()=>void>();
export function onVehiclePosition(listener:()=>void){
  listeners.add(listener);return ()=>{listeners.delete(listener);};
}
export function validatedPosition(p:LocationObject,now=Date.now()):Position|undefined{
  const {longitude:x,latitude:y,accuracy}=p.coords;
  if (p.mocked || !Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90||
      accuracy===null||!(accuracy>0&&accuracy<=50)||!(p.timestamp<=now && now-p.timestamp<=30000)) return;
  return {coordinate:[x,y],accuracy,timestamp:p.timestamp};
}

export function observeVehiclePosition(p:LocationObject,now=Date.now()){
  const position=validatedPosition(p,now);
  if(position&&(!latest||latest.timestamp>now||p.timestamp>latest.timestamp)){
    const speed=p.coords.speed;
    if(position.accuracy<=20&&typeof speed==='number'&&speed>=0.55&&speed<=2.25){
      if(!walkingSince||p.timestamp-walkingAt>4000||p.timestamp<=walkingAt)walkingSince=p.timestamp;
      walkingAt=p.timestamp;
    }else walkingAt=walkingSince=0;
    latest=position;
    for(const listener of listeners)listener();
  }
}

export function recentVehiclePosition(since:number,now=Date.now()){
  return latest && latest.timestamp>=since && latest.timestamp<=now && now-latest.timestamp<=30000 ? latest : undefined;
}
export function clearVehiclePosition(){latest=undefined;walkingAt=walkingSince=0;}

/** A parking check has a bounded lifetime and never feeds the location-sharing
 * cache. Late OS replies cannot queue a lock or start a new ride. */
export function createParkingCheck(read:()=>Promise<LocationObject|undefined>,timeoutMs=6500){
  let inFlight:Promise<Position|undefined>|undefined;
  async function bounded(){
    const started=Date.now();
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const data=await Promise.race([read(),new Promise<undefined>(resolve=>{
        timer=setTimeout(()=>resolve(undefined),timeoutMs);
      })]);
      const now=Date.now();
      if(!data||now-started>timeoutMs||data.timestamp<started-1500)return;
      return validatedPosition(data,now);
    }catch{return;}
    finally{clearTimeout(timer);}
  }
  return async(since:number)=>{
    const requestTime=Date.now();
    const fix=await (inFlight??=bounded().finally(()=>{inFlight=undefined;}));
    if(fix&&fix.timestamp>=since)return fix;
    // A watcher that delivered a new location during the request is valid.
    // Never fall back to the same stale position that triggered this check.
    return recentVehiclePosition(Math.max(since,requestTime-1500));
  };
}

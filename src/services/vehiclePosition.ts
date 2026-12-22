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
export function createParkingCheck(read:()=>Promise<LocationObject|undefined>,timeoutMs=6500,attempts=1){
  let inFlight:Promise<LocationObject|undefined>|undefined;
  const sample=()=>{
    if(!inFlight){
      const pending=Promise.resolve().then(read).catch(()=>undefined).finally(()=>{if(pending===inFlight)inFlight=undefined;});
      inFlight=pending;
    }
    return inFlight;
  };
  return async(since:number,accept:(position:Position)=>boolean=()=>true)=>{
    const started=Date.now(),until=started+timeoutMs,minTime=Math.max(since,started-1500);
    let timer:ReturnType<typeof setTimeout>|undefined,retry:ReturnType<typeof setTimeout>|undefined;
    let best:Position|undefined,done=false,finish!:(p?:Position)=>void;
    let request:Promise<LocationObject|undefined>|undefined;
    const result=new Promise<Position|undefined>(resolve=>{finish=resolve;});
    const consider=(p?:Position)=>{
      if(done||!p||p.timestamp<minTime||Date.now()>until)return;
      if(!best||p.accuracy<best.accuracy)best=p;
      if(accept(p)){done=true;finish(p);}
    };
    // A real navigation/location update can arrive while Core Location is
    // trying to satisfy a one-shot request. It need not wait for that timeout.
    const off=onVehiclePosition(()=>consider(recentVehiclePosition(minTime)));
    const attempt=async(remaining:number)=>{
      request=sample();
      const raw=await request;
      if(done)return;
      if(raw)consider(validatedPosition(raw));
      consider(recentVehiclePosition(minTime));
      if(done)return;
      // Give a cached or borderline first result one opportunity to improve,
      // within the same overall timeout. No continuous parking watcher.
      if(remaining>1&&Date.now()+350<until)retry=setTimeout(()=>void attempt(remaining-1),350);
      else finish(best);
    };
    try{
      timer=setTimeout(()=>finish(best),timeoutMs);
      void attempt(attempts);
      return await result;
    }finally{
      done=true;off();clearTimeout(timer);clearTimeout(retry);
      // A watcher can win before the one-shot OS promise settles. Don't
      // let a stuck, superseded request starve the next parking attempt.
      if(request===inFlight)inFlight=undefined;
    }
  };
}

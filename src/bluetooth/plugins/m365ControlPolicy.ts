// SPDX-License-Identifier: AGPL-3.0-only
import {defaultLimits,withinStationarySpeed} from './stationaryLimits';
import type {BridgeSnapshot} from '../types';
export const M365_CONTROL_PLUGIN='xiaomi-m365-v1';
export interface M365RideControls {unlockOnStart:boolean;lockOnFinish:boolean;}
export const defaultM365RideControls:M365RideControls={unlockOnStart:false,lockOnFinish:false};
export function restoreM365RideControls(raw:string|null):M365RideControls{try{const p=JSON.parse(raw||'{}');return {unlockOnStart:p.unlockOnStart===true,lockOnFinish:p.lockOnFinish===true};}catch{return {...defaultM365RideControls};}}
export function m365ControlsAvailable(s:BridgeSnapshot,id:string){return s.pluginId===M365_CONTROL_PLUGIN&&s.vehicleId===id&&s.state==='connected'&&!s.simulated&&!!s.capabilities?.commands.includes('lock');}
// Cached readings steer presentation and automatic triggers. A write still
// requires its own live controller check on the serialized Bluetooth queue.
export const LOCK_SPEED_KMH=defaultLimits.lockLimitKmh;
export const LOCK_SPEED_HINT='Slow down to the selected stationary limit and try again.';
export const PARKED_SPEED_TTL=15000;
export const MOVING_SPEED_TTL=3000;
export const LOCK_STATE_TTL=30000;

export function withinLockSpeed(value:unknown,limit=LOCK_SPEED_KMH){
  return withinStationarySpeed(value,limit);
}
export function lockReading(s:BridgeSnapshot,now=Date.now()){
  const lock=s.extensions.locked;
  if(s.state==='connected'&&!s.simulated&&lock?.source==='vehicle'&&lock.unit==='boolean'&&
    typeof lock.value==='boolean'&&lock.timestamp>=(s.connectedAt??0)&&
    lock.timestamp<=now&&now-lock.timestamp<=LOCK_STATE_TTL)return lock.value;
}
export function lockLimit(s:BridgeSnapshot,locked:boolean,automatic=false){
  const limit=(s.controlLimits??defaultLimits)[locked?'lockLimitKmh':'unlockLimitKmh'];
  // Unattended actions may be made stricter, never more permissive than
  // the existing slow-speed interlock, even during developer testing.
  return automatic?Math.min(limit,LOCK_SPEED_KMH):limit;
}
export function speedExpiry(s:BridgeSnapshot) {
  const r=s.fields.speed;
  if(!r||r.source!=='vehicle'||r.unit!=='m/s'||typeof r.value!=='number'||!Number.isFinite(r.value)||
     r.value<0||!(r.timestamp>0&&r.timestamp>=(s.connectedAt??0)))return;
  return r.timestamp+(r.value===0?PARKED_SPEED_TTL:MOVING_SPEED_TTL);
}
export function lockSpeedAllowed(s:BridgeSnapshot,now=Date.now(),locked=true,automatic=false){
  const expires=speedExpiry(s);
  return s.state==='connected'&&!s.simulated&&expires!==undefined&&s.fields.speed!.timestamp<=now&&
    now<=expires&&withinLockSpeed(s.fields.speed!.value,lockLimit(s,locked,automatic));
}
/** A stale cache can request a probe. Invalid units and future samples
 * cannot authorize a command. Hardware is always checked before writing. */
export function canRequestLock(s:BridgeSnapshot,locked:boolean,now=Date.now()){
  if(s.state!=='connected'||s.simulated||s.controlLimits===null)return false;
  const r=s.fields.speed;
  if(!r||r.timestamp<(s.connectedAt??0))return true;
  const expiry=speedExpiry(s);
  return expiry!==undefined&&(now>expiry||lockSpeedAllowed(s,now,locked));
}
export function safeStationary(s:BridgeSnapshot,now=Date.now()){
  return lockSpeedAllowed(s,now,true)&&withinStationarySpeed(s.fields.speed?.value,0);
}

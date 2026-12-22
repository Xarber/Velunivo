// SPDX-License-Identifier: AGPL-3.0-only
import { distance } from '../../core/geo';
import type { SavedPlace } from '../../core/places';
import type { Fix } from '../../core/types';
import type { BridgeSnapshot } from '../types';
import { m365ControlsAvailable, lockSpeedAllowed } from './m365ControlPolicy';

export const TRUST_RADII = [30, 50, 100, 200, 500] as const;
export type TrustedStop = {placeId:string; radius:number; proximity:boolean};
export type ProximitySettings = {lockFar:boolean; unlockNear:boolean; trusted:TrustedStop[]};
export function readProximity(raw:string|null):ProximitySettings {
  const result:ProximitySettings={lockFar:false,unlockNear:false,trusted:[]};
  try {
    const source=JSON.parse(raw||'{}');
    if (!Array.isArray(source?.trusted)) return result;
    result.lockFar=source.lockFar===true;
    result.unlockNear=source.unlockNear===true;
    for (const entry of source.trusted) {
      if (typeof entry?.placeId!=='string'||!entry.placeId || !TRUST_RADII.some(r=>r===entry.radius) ||
        result.trusted.some(t=>t.placeId===entry.placeId)) continue;
      result.trusted.push({placeId:entry.placeId,radius:entry.radius,proximity:entry.proximity===true});
    }
  } catch { /* Corrupt preferences must never enable automation. */ }
  return result;
}

export type Position=Pick<Fix,'coordinate'|'accuracy'|'timestamp'>;
export function isTrustedStop(settings:ProximitySettings,places:readonly SavedPlace[],fix:Position|undefined,
                              forProximity:boolean,now=Date.now()) {
  if (!fix || !(fix.timestamp<=now && now-fix.timestamp<=30000 && fix.accuracy>0 && fix.accuracy<=50)) return false;
  return settings.trusted.some(({placeId,radius,proximity})=>{
    if (forProximity&&!proximity) return false;
    const place=places.find(p=>p.id===placeId);
    // An uncertain position on a boundary cannot silently exempt a whole street.
    return !!place && distance(place.coordinate,fix.coordinate)+fix.accuracy<=radius;
  });
}

// dBm describes a radio measurement, never a distance or an identity.
export function signalReading(snapshot:BridgeSnapshot,vehicleId:string,now=Date.now(),ttl=15000){
  const r=snapshot.fields.signal;
  if (snapshot.state!=='connected'||snapshot.simulated||snapshot.vehicleId!==vehicleId||!r||
      r.source!=='vehicle'||r.unit!=='dBm'||typeof r.value!=='number'||!(r.value>=-126&&r.value<0)||
      !(r.timestamp<=now && now-r.timestamp<=ttl && r.timestamp>=(snapshot.connectedAt??Infinity))) return;
  return {value:r.value,timestamp:r.timestamp};
}

const NEAR=-43, FAR=-88;
export type ProximityAction='lock'|'unlock';
function inZone(value:number,action:ProximityAction){return action==='lock'?value<=FAR:value>=NEAR;}
function lockReading(s:BridgeSnapshot,now:number) {
  const lock=s.extensions.locked;
  if(lock?.source==='vehicle'&&lock.unit==='boolean'&&typeof lock.value==='boolean'&&
     lock.timestamp>=(s.connectedAt??Infinity)&&lock.timestamp<=now&&now-lock.timestamp<=9000)return lock.value;
}

export function canAct(s:BridgeSnapshot,id:string,action:ProximityAction,now=Date.now()) {
  const r=signalReading(s,id,now,3500);
  return !!r&&inZone(r.value,action)&&m365ControlsAvailable(s,id)&&lockSpeedAllowed(s,now)&&
    s.fields.speed!.timestamp>=(s.connectedAt??Infinity)&&lockReading(s,now)===(action==='unlock');
}

/** One detector per authenticated connection. Require a transition, then three
 * distinct low-speed samples. A held signal never undoes a manual override.
 * No pending action survives disconnection, stale speed or an active ride. */
export class ProximityDetector {
  private last=0;
  private since=0;
  private count=0;
  private pending?:ProximityAction;
  private approached=false;
  private departed=false;
  private connectedAt?:number;
  private lastSpeed=0;
  reset(){
    this.last=this.since=this.count=this.lastSpeed=0;
    this.approached=this.departed=false;
    this.pending=this.connectedAt=undefined;
  }
  observe(snapshot:BridgeSnapshot,id:string,now=Date.now()):ProximityAction|undefined {
    const reading=signalReading(snapshot,id,now,3500);
    if (!reading||!m365ControlsAvailable(snapshot,id)) {this.reset();return;}
    if(this.connectedAt!==snapshot.connectedAt||reading.timestamp-this.last>3500) this.reset();
    this.connectedAt=snapshot.connectedAt;
    if (!lockSpeedAllowed(snapshot,now)) {
      this.count=0; this.pending=undefined;
      return;
    }
    const speedTime=snapshot.fields.speed!.timestamp;
    if(reading.timestamp<=this.last||speedTime<=this.lastSpeed)return;
    this.last=reading.timestamp;
    this.lastSpeed=speedTime;
    if(reading.value<=NEAR-14) this.departed=true;
    if(reading.value>=FAR+14) this.approached=true;
    const action=this.approached&&inZone(reading.value,'lock')?'lock':
      this.departed&&inZone(reading.value,'unlock')?'unlock':undefined;
    if(!action||!canAct(snapshot,id,action,now)) {
      // Manual locking while already close (or unlocking when far) wins
      // until the user actually exits and enters the zone again.
      const current=lockReading(snapshot,now);
      if(current===false && reading.value>=NEAR)this.departed=false;
      if(current===true && reading.value<=FAR)this.approached=false;
      this.count=0;this.pending=undefined;
      return;
    }
    if(this.pending!==action){this.since=this.last;this.count=0;this.pending=action;}
    if(++this.count<3||this.last-this.since<2200)return;
    if(action==='lock')this.approached=false;
    else this.departed=false;
    this.count=0;this.pending=undefined;
    return action;
  }
}

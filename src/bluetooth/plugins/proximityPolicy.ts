// SPDX-License-Identifier: AGPL-3.0-only
import { distance } from '../../core/geo';
import type { SavedPlace } from '../../core/places';
import type { Fix } from '../../core/types';
import type { BridgeSnapshot } from '../types';
import { m365ControlsAvailable, lockSpeedAllowed, lockReading } from './m365ControlPolicy';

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
export type StopStatus='inside'|'outside'|'uncertain';

/** Use both edges of the accuracy circle. Neither a missing fix nor an
 * overlapping circle establishes that the scooter is outside a trusted place. */
export function trustedStopStatus(settings:ProximitySettings,places:readonly SavedPlace[],fix:Position|undefined,
                                  forProximity:boolean,now=Date.now()):StopStatus {
  let result:StopStatus='outside';
  for(const {placeId,radius,proximity} of settings.trusted){
    if(forProximity&&!proximity)continue;
    const place=places.find(p=>p.id===placeId);
    if(!place)continue; // Removing a saved place removes its exception.
    if(!fix||!(fix.timestamp<=now&&now-fix.timestamp<=30000&&fix.accuracy>0&&fix.accuracy<=50)||
       !(Math.abs(fix.coordinate[0])<=180&&Math.abs(fix.coordinate[1])<=90))return 'uncertain';
    const meters=distance(place.coordinate,fix.coordinate);
    if(meters+fix.accuracy<=radius)return 'inside';
    if(!Number.isFinite(meters)||meters-fix.accuracy<=radius)result='uncertain';
  }
  return result;
}
export function isTrustedStop(settings:ProximitySettings,places:readonly SavedPlace[],fix:Position|undefined,
                              forProximity:boolean,now=Date.now()){
  return trustedStopStatus(settings,places,fix,forProximity,now)==='inside';
}

export async function resolveTrustedStop(settings:ProximitySettings,places:readonly SavedPlace[],
                                         cached:Position|undefined,forProximity:boolean,
                                         refresh:()=>Promise<Position|undefined>){
  let position=cached;
  if(trustedStopStatus(settings,places,position,forProximity)==='uncertain'){
    position=await refresh().catch(()=>undefined);
  }
  return {position,status:trustedStopStatus(settings,places,position,forProximity)};
}

// dBm describes a radio measurement, never a distance or an identity.
export function signalReading(snapshot:BridgeSnapshot,vehicleId:string,now=Date.now(),ttl=15000){
  const r=snapshot.fields.signal;
  if (snapshot.state!=='connected'||snapshot.simulated||snapshot.vehicleId!==vehicleId||!r||
      r.source!=='vehicle'||r.unit!=='dBm'||typeof r.value!=='number'||!(r.value>=-126&&r.value<0)||
      !(r.timestamp<=now && now-r.timestamp<=ttl && r.timestamp>=(snapshot.connectedAt??Infinity))) return;
  return {value:r.value,timestamp:r.timestamp};
}

// A near transition is measured in dBm, not a percent of a guessed distance.
// Require 10 dB of separation so a jittering radio cannot undo a manual lock.
export const NEAR_DBM=-55;
const NEAR=NEAR_DBM, FAR=-88;
export const SIGNAL_WINDOW=5000;
export type ProximityAction='lock'|'unlock';
function inZone(value:number,action:ProximityAction){return action==='lock'?value<=FAR:value>=NEAR;}
export function canAct(s:BridgeSnapshot,id:string,action:ProximityAction,now=Date.now()) {
  const r=signalReading(s,id,now,SIGNAL_WINDOW);
  return !!r&&inZone(r.value,action)&&m365ControlsAvailable(s,id)&&s.controlLimits!==null&&lockSpeedAllowed(s,now,action==='lock',true)&&
    s.fields.speed!.timestamp>=(s.connectedAt??Infinity)&&lockReading(s,now)===(action==='unlock');
}

/** One detector per authenticated connection. Require a transition, then three
 * distinct signal samples at low speed. A held signal never undoes a manual override.
 * No pending action survives disconnection, stale speed or an active ride. */
export class ProximityDetector {
  private last=0;
  private since=0;
  private count=0;
  private pending?:ProximityAction;
  private approached=false;
  private departed=false;
  private connectedAt?:number;
  reset(){
    this.last=this.since=this.count=0;
    this.approached=this.departed=false;
    this.pending=this.connectedAt=undefined;
  }
  observe(snapshot:BridgeSnapshot,id:string,now=Date.now()):ProximityAction|undefined {
    const reading=signalReading(snapshot,id,now,SIGNAL_WINDOW);
    if (!reading||!m365ControlsAvailable(snapshot,id)) {this.reset();return;}
    if(this.connectedAt!==snapshot.connectedAt||reading.timestamp-this.last>SIGNAL_WINDOW) this.reset();
    this.connectedAt=snapshot.connectedAt;
    const locked=lockReading(snapshot,now);
    if(snapshot.controlLimits===null||locked===undefined||!lockSpeedAllowed(snapshot,now,!locked,true)){
      this.count=0; this.pending=undefined;
      return;
    }
    // A parked scooter may send several independent RSSI readings between
    // speed updates. Never count an old RSSI twice, even on a new speed event.
    if(reading.timestamp<=this.last)return;
    this.last=reading.timestamp;
    if(reading.value<=NEAR-10) this.departed=true;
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

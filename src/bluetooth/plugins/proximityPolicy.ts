// SPDX-License-Identifier: AGPL-3.0-only
import {airlockThresholds,sensitivityLevel,standardAirlock,type AirlockSensitivity} from './proximitySensitivity';
import { distance } from '../../core/geo';
import type { SavedPlace } from '../../core/places';
import type { Fix } from '../../core/types';
import type { BridgeSnapshot } from '../types';
import { m365ControlsAvailable, lockSpeedAllowed, lockReading } from './m365ControlPolicy';

export const TRUST_RADII = [30, 50, 100, 200, 500] as const;
export type TrustedStop = {placeId:string; radius:number; proximity:boolean};
export type ProximitySettings = AirlockSensitivity & {lockFar:boolean; unlockNear:boolean; foregroundUnlock?:boolean; steps?:boolean; trusted:TrustedStop[]};
export function readProximity(raw:string|null):ProximitySettings {
  const result:ProximitySettings={lockFar:false,unlockNear:false,trusted:[]};
  try {
    const source=JSON.parse(raw||'{}');
    if (!Array.isArray(source?.trusted)) return result;
    result.lockFar=source.lockFar===true;
    result.unlockNear=source.unlockNear===true;
    if(source.foregroundUnlock===true)result.foregroundUnlock=true;
    if(source.steps===true)result.steps=true;
    for(const key of ['lockSensitivity','unlockSensitivity'] as const){
      if(source[key]!==undefined)result[key]=sensitivityLevel(source[key]);
    }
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

type RefreshParking=(accept:(position:Position)=>boolean)=>Promise<Position|undefined>;
export async function resolveTrustedStop(settings:ProximitySettings,places:readonly SavedPlace[],
                                         cached:Position|undefined,forProximity:boolean,
                                         refresh:RefreshParking){
  const classify=(fix?:Position)=>trustedStopStatus(settings,places,fix,forProximity);
  const old=classify(cached);
  // A phone can already be leaving when the ride ends. An accurate fix inside
  // a trusted place protects the stop for its full 30s lifetime. Never let a
  // similarly old point OUTSIDE authorize a new ride-end lock.
  const relevant=settings.trusted.some(t=>(!forProximity||t.proximity)&&places.some(p=>p.id===t.placeId));
  if(!relevant||(old!=='uncertain'&&cached&&(forProximity||Date.now()-cached.timestamp<=5000)))
    return {position:cached,status:old};
  const fresh=await refresh(fix=>classify(fix)!=='uncertain').catch(()=>undefined);
  // A poor indoor result must not throw away the last reliable parking fix.
  // Never authorize an outside lock using an older or less certain reading.
  if(old==='inside'&&classify(cached)==='inside'&&(!fresh||classify(fresh)==='uncertain'))
    return {position:cached,status:'inside' as const};
  const position=fresh&&(!cached||cached.timestamp<=fresh.timestamp||cached.timestamp>Date.now())?fresh:cached;
  const status=classify(position);
  if(status==='outside'&&(!fresh||position!==fresh||Date.now()-fresh.timestamp>5000))
    return {position,status:'uncertain' as const};
  return {position,status};
}

/** The measured centre may be in the trusted area while its uncertainty
 * crosses the boundary. This can only suppress a lock, never permit one. */
export function nearTrustedStop(settings:ProximitySettings,places:readonly SavedPlace[],
                                fix:Position|undefined,forProximity:boolean,now=Date.now()){
  if(!fix||!(fix.timestamp<=now&&now-fix.timestamp<=30000&&fix.accuracy>0&&fix.accuracy<=50))return false;
  return settings.trusted.some(rule=>{
    if(forProximity&&!rule.proximity)return false;
    const place=places.find(p=>p.id===rule.placeId);
    return !!place&&distance(place.coordinate,fix.coordinate)<=rule.radius;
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

// A near transition is measured in dBm, not a percent of a guessed distance.
// Require 10 dB of separation so a jittering radio cannot undo a manual lock.
// Keep the diagnostic meter on a consistent scale when a user adjusts a control.
export const NEAR_DBM=standardAirlock.near;
export const SIGNAL_WINDOW=5000;
export type ProximityAction='lock'|'unlock';
function inZone(value:number,action:ProximityAction,limits:typeof standardAirlock){
  return action==='lock'?value<=limits.far:value>=limits.near;
}
export function canAct(s:BridgeSnapshot,id:string,action:ProximityAction,now=Date.now(),walkingDeparture=false,
                       limits=standardAirlock) {
  const r=signalReading(s,id,now,SIGNAL_WINDOW);
  return !!r&&(inZone(r.value,action,limits)||(walkingDeparture&&action==='lock'&&r.value<=limits.earlyFar))&&m365ControlsAvailable(s,id)&&s.controlLimits!==null&&lockSpeedAllowed(s,now,action==='lock',true)&&
    s.fields.speed!.timestamp>=(s.connectedAt??Infinity)&&lockReading(s,now)===(action==='unlock');
}

/** One detector per authenticated connection. Require a transition, then three
 * distinct signal samples at low speed. A held signal never undoes a manual override.
 * No pending action survives disconnection, stale speed or an active ride. */
export class ProximityDetector {
  readonly limits:typeof standardAirlock;
  constructor(settings:AirlockSensitivity={}){this.limits=airlockThresholds(settings);}
  private last=0;
  private since=0;
  private count=0;
  private pending?:ProximityAction;
  private approached=false;
  private departed=false;
  private connectedAt?:number;
  private trend:{value:number;timestamp:number}[]=[];
  private wasLocked?:boolean;
  private initialApproach=false;
  private departureAt=0;
  private early=false;
  private waitingForSteps=0;
  get walkingDeparture(){return this.early;}
  leftUnlocked(now=Date.now()){
    return this.departureAt>0&&now>=this.departureAt&&now-this.departureAt<=12500;
  }
  reset(){
    this.last=this.since=this.count=0;
    this.approached=this.departed=false;
    this.pending=this.connectedAt=undefined;
    this.trend=[];this.wasLocked=undefined;this.departureAt=0;
    this.initialApproach=this.early=false;this.waitingForSteps=0;
  }
  observe(snapshot:BridgeSnapshot,id:string,now=Date.now(),walking=false,allowUnlock=true):ProximityAction|undefined {
    const {far,near,earlyFar,steepFar}=this.limits;
    const reading=signalReading(snapshot,id,now,SIGNAL_WINDOW);
    if (!reading||!m365ControlsAvailable(snapshot,id)) {this.reset();return;}
    if(this.connectedAt!==snapshot.connectedAt||reading.timestamp-this.last>SIGNAL_WINDOW) this.reset();
    this.connectedAt=snapshot.connectedAt;
    const locked=lockReading(snapshot,now);
    if(locked!==undefined&&locked!==this.wasLocked){
      this.initialApproach=this.wasLocked===undefined&&locked&&now-(snapshot.connectedAt??0)<=10000;
      this.wasLocked=locked;this.trend=[];this.count=0;this.pending=undefined;
      this.departureAt=this.waitingForSteps=0;
    }
    if(snapshot.controlLimits===null||locked===undefined||!lockSpeedAllowed(snapshot,now,!locked,true)){
      this.count=0;this.trend=[];this.pending=undefined;
      this.waitingForSteps=this.departureAt=0;
      return;
    }
    // Retain evidence of leaving the close zone, but require a new set of
    // measurements after the user brings the app forward. Never queue a write.
    if(locked&&!allowUnlock){
      if(reading.value<=near-10)this.departed=true;
      this.last=Math.max(this.last,reading.timestamp);
      this.trend=[];this.pending=undefined;this.count=0;
      return;
    }
    // A parked scooter may send several independent RSSI readings between
    // speed updates. Never count an old RSSI twice, even on a new speed event.
    if(reading.timestamp<=this.last){
      // A pedometer response can arrive just after the third radio reading.
      // Re-evaluate only a qualifying departure, without counting it twice.
      if(walking&&!locked&&this.approached&&this.waitingForSteps===reading.timestamp&&
         now-reading.timestamp<=1800&&canAct(snapshot,id,'lock',now,true,this.limits))
        return this.claimDeparture();
      return;
    }
    this.waitingForSteps=0;
    this.last=reading.timestamp;
    this.early=false;
    // Three independent samples, all with the same verified lock state.
    // Two changes in the same direction defeat an isolated radio dip.
    this.trend=[...this.trend.slice(-2),reading];
    const [a,b,c]=this.trend;
    const steady=c&&c.timestamp-a.timestamp>=1200&&c.timestamp-a.timestamp<=6000;
    const falling=c&&c.timestamp-a.timestamp>=700&&c.timestamp-a.timestamp<=6000&&
      a.value-b.value>=2&&b.value-c.value>=2&&a.value-c.value>=10;
    // Without motion evidence, require a much steeper, sustained drop
    // starting near the vehicle and ending with a distinctly weak signal.
    const steep=falling&&c.timestamp-a.timestamp>=900&&a.value>=-68&&c.value<=steepFar&&
      a.value-b.value>=4&&b.value-c.value>=4&&a.value-c.value>=18;
    const rising=steady&&b.value-a.value>=3&&c.value-b.value>=3&&c.value-a.value>=12;
    if(!locked&&this.approached&&reading.value<=earlyFar&&
       (falling||reading.value<=far||walking&&a.value-reading.value>=8))this.departureAt=now;
    if(reading.value>earlyFar+4)this.departureAt=0;
    if(!locked&&falling&&this.approached&&canAct(snapshot,id,'lock',now,true,this.limits)){
      if(walking||steep)return this.claimDeparture();
      this.waitingForSteps=reading.timestamp;
    }
    const arrived=this.initialApproach&&steady&&now-(snapshot.connectedAt??0)<=15000&&
      c.timestamp-a.timestamp>=2200&&this.trend.every(sample=>sample.value>=near-1);
    if(walking&&(rising&&this.departed||arrived)&&canAct(snapshot,id,'unlock',now,false,this.limits)){
      this.departed=this.initialApproach=false;this.count=0;this.pending=undefined;
      return 'unlock';
    }
    if(reading.value<=near-10) this.departed=true;
    if(reading.value>=far+14) this.approached=true;
    const action=this.approached&&inZone(reading.value,'lock',this.limits)?'lock':
      this.departed&&inZone(reading.value,'unlock',this.limits)?'unlock':undefined;
    if(!action||!canAct(snapshot,id,action,now,false,this.limits)) {
      // Manual locking while already close (or unlocking when far) wins
      // until the user actually exits and enters the zone again.
      const current=lockReading(snapshot,now);
      if(current===false && reading.value>=near)this.departed=false;
      if(current===true && reading.value<=far)this.approached=false;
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
  private claimDeparture(){
    this.approached=false;this.early=true;this.count=this.waitingForSteps=0;this.pending=undefined;
    return 'lock' as const;
  }
}

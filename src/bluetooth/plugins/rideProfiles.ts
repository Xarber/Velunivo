// SPDX-License-Identifier: AGPL-3.0-only
import {profileNumber,ProfileNumber} from './pro2ShfwLayout';
import type {ShfwPreferences} from './shfwPreferences';
import type {ShfwState} from './pro2Controls';

export type ProfileSettings=Pick<ShfwPreferences,'autoProfile'|'primaryProfile'|'alternateProfile'|'labels'>;
export function changePair(p:ProfileSettings,primary:boolean,choice:ProfileNumber){
  const first=primary?choice:choice===p.primaryProfile?p.alternateProfile:p.primaryProfile;
  const second=primary?(choice===p.alternateProfile?p.primaryProfile:p.alternateProfile):choice;
  return {primaryProfile:first,alternateProfile:second};
}

function profileAvailable(p:ProfileSettings,state:ShfwState,now:number) {
  if(!p.autoProfile||!profileNumber(p.primaryProfile)||!profileNumber(p.alternateProfile)||
     p.primaryProfile===p.alternateProfile||state.status!=='ready'||state.recovery||
     !profileNumber(state.active)||!state.checkedAt||now<state.checkedAt||now-state.checkedAt>30000)return;
  return true;
}

/** A third active slot always returns to the configured default. */
export function profileChoice(p:ProfileSettings,state:ShfwState,now:number) {
  if(!profileAvailable(p,state,now))return;
  return state.active===p.primaryProfile?p.alternateProfile:p.primaryProfile;
}

/** One opportunity per real ride. Once we have an answer (including
 * "disabled" or "already active"), telemetry must never reapply it. */
export class RideProfileStart {
  private handled=false;
  constructor(private readonly began:number){}
  withinWindow(now:number){return now>=this.began&&now-this.began<=20000;}
  pending(now:number){return !this.handled&&this.withinWindow(now);}
  take(p:ProfileSettings,state:ShfwState,charging:boolean,now:number){
    if(this.handled)return;
    if(!this.withinWindow(now)||!p.autoProfile||charging||state.busy==='profile'||state.recovery){
      this.handled=true;
      return;
    }
    if(state.busy||!profileAvailable(p,state,now))return;
    this.handled=true;
    if(state.active!==p.primaryProfile)return p.primaryProfile;
  }
}

export function profileAction(vehicleId:string,connection:number,p:ProfileSettings,state:ShfwState,now:number) {
  const profile=profileChoice(p,state,now);
  if(!profile||!vehicleId||!Number.isSafeInteger(connection)||connection<=0||connection>now||state.busy)return;
  return {
    profile,from:state.active!,
    // Bind both expected values and the connection. Late interactions
    // must not toggle the new profile back or migrate to another scooter.
    target:'vehicle-profile:'+connection+':'+state.active+':'+profile+':'+encodeURIComponent(vehicleId),
    name:p.labels[profile-1]?.name,
  };
}

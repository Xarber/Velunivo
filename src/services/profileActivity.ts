// SPDX-License-Identifier: AGPL-3.0-only
import {bluetoothBridge} from '../bluetooth/service';
import {storeFor} from '../bluetooth/plugins/shfwStore';
import {profileAction} from '../bluetooth/plugins/rideProfiles';
import {t} from '../i18n/core';

function current(id:string,now:number,busy=false){
  const session=bluetoothBridge.verifiedM365(id),hardware=session?.shfw,serial=session?.identity.serial;
  const snapshot=bluetoothBridge.getSnapshot();
  if(!hardware||!serial||!snapshot.connectedAt||snapshot.fields.charging?.value===true)return;
  const local=storeFor(serial).getSnapshot();
  if(!local.ready||local.saving)return;
  const state=hardware.getSnapshot();
  const action=profileAction(id,snapshot.connectedAt,local.preferences,busy?{...state,busy:undefined}:state,now);
  if(action)return {hardware,action};
}

export function profileActivityFields(vehicleId:string,now=Date.now()) {
  const match=current(vehicleId,now);
  if(!match)return {};
  const {action}=match;
  return {profileTarget:action.target,profileLabel:action.name||t('Profile')+' '+action.profile,
    profileNumber:action.profile};
}

// The app never accepts a vehicle operation from a URL. An authenticated tap
// must match the current session, enabled preference and both profile slots.
export async function activateActivityProfile(target:string,tapped:number){
  const id=bluetoothBridge.getSnapshot().vehicleId;
  const invalid=()=>new Error('Profile unavailable');
  if(!id||Date.now()<tapped-1000||Date.now()-tapped>5000)throw invalid();
  // JS may have been suspended since the last profile heartbeat. Only
  // refresh the same session on an actual, recent ActivityKit tap. Rebuild
  // the exact action below after checking what the scooter now reports.
  const snapshot=bluetoothBridge.getSnapshot(),hardware=bluetoothBridge.shfw(id);
  const state=hardware?.getSnapshot();
  if(hardware&&state&&!state.busy&&!state.recovery&&snapshot.connectedAt&&
     target.startsWith('vehicle-profile:'+snapshot.connectedAt+':')&&target.endsWith(':'+encodeURIComponent(id))&&
     (!state.checkedAt||Date.now()-state.checkedAt>30000)){
    await hardware.refreshProfile();
    if(bluetoothBridge.shfw(id)!==hardware||Date.now()-tapped>5000)throw invalid();
  }
  const request=current(id,Date.now());
  if(!request||request.action.target!==target)throw invalid();
  const allowed=()=>{
    const match=current(id,Date.now(),true);
    return match?.hardware===request.hardware&&match.action.target===target&&
      Date.now()>=tapped-1000&&Date.now()-tapped<8500;
  };
  await request.hardware.selectProfile(request.action.profile,allowed);
  if(bluetoothBridge.shfw(id)!==request.hardware||
     request.hardware.getSnapshot().active!==request.action.profile)throw invalid();
}

// SPDX-License-Identifier: AGPL-3.0-only
import {needsPairing} from '../core/vehicleActivity';
import {bluetoothBridge} from '../bluetooth/service';
import {createVehicleAction} from '../bluetooth/plugins/vehicleAction';
import {isRideLocked} from './rideLock';

import {AppState} from 'react-native';
import {getProximityStore} from '../bluetooth/plugins/proximity';

export function unlockNeedsApp(id:string){
 const serial=bluetoothBridge.association(id)?.identity.serial;
 const entry=serial?getProximityStore(serial).get():undefined;
 return !entry?.ready||entry.saving||!!entry.value.foregroundUnlock;
}
const dispatch=createVehicleAction(bluetoothBridge,isRideLocked,
 id=>!unlockNeedsApp(id)||AppState.currentState==='active');
export async function handleRidingPromptLock(target:string,tapped:number){
 if(target.startsWith('ride-prompt:unlock:')){
  const id=decodeURIComponent(target.slice('ride-prompt:unlock:'.length));
  // The authenticated open-app intent can arrive just before didBecomeActive.
  if(unlockNeedsApp(id)&&AppState.currentState!=='active'){
   await new Promise<void>(resolve=>{
    const finish=()=>{clearTimeout(timer);listener.remove();resolve();};
    const listener=AppState.addEventListener('change',state=>{if(state==='active')finish();});
    const timer=setTimeout(finish,2000);
   });
  }
 }
 return dispatch(target,tapped);
}
/** Reject stale notifications, wrong-vehicle requests and retries after a successful repair. */
export async function retryRejectedPairing(id:string,automatic=false){
 const current=bluetoothBridge.getSnapshot();
 if(!needsPairing(current,bluetoothBridge.association(id)))return;
 await bluetoothBridge.pairAgain(id,automatic);
}

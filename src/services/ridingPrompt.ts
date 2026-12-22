// SPDX-License-Identifier: AGPL-3.0-only
import {needsPairing} from '../core/vehicleActivity';
import {bluetoothBridge} from '../bluetooth/service';
import {m365ControlsAvailable,lockSpeedAllowed,LOCK_SPEED_HINT} from '../bluetooth/plugins/m365ControlPolicy';
/** Only native widget interaction events call this; public deep links never write to the scooter. */
export async function handleRidingPromptLock(target:string){
 const match=/^ride-prompt:(lock|unlock):(.+)$/.exec(target);if(!match)return;
 const id=decodeURIComponent(match[2]),snapshot=bluetoothBridge.getSnapshot();
 if(!m365ControlsAvailable(snapshot,id)||!lockSpeedAllowed(snapshot))throw new Error(LOCK_SPEED_HINT);
 const locked=snapshot.extensions.locked;
 if(locked?.source!=='vehicle'||typeof locked.value!=='boolean'||Math.abs(Date.now()-locked.timestamp)>=10000||
   locked.value===(match[1]==='lock'))return;
 await bluetoothBridge.setLocked(id,match[1]==='lock');
}
/** Reject stale notifications, wrong-vehicle requests and retries after a successful repair. */
export async function retryRejectedPairing(id:string,automatic=false){
 const current=bluetoothBridge.getSnapshot();
 if(!needsPairing(current,bluetoothBridge.association(id)))return;
 await bluetoothBridge.pairAgain(id,automatic);
}

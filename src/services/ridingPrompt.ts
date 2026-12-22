// SPDX-License-Identifier: AGPL-3.0-only
import {needsPairing} from '../core/vehicleActivity';
import {bluetoothBridge} from '../bluetooth/service';
import {createVehicleAction} from '../bluetooth/plugins/vehicleAction';
import {isRideLocked} from './rideLock';

export const handleRidingPromptLock=createVehicleAction(bluetoothBridge,isRideLocked);
/** Reject stale notifications, wrong-vehicle requests and retries after a successful repair. */
export async function retryRejectedPairing(id:string,automatic=false){
 const current=bluetoothBridge.getSnapshot();
 if(!needsPairing(current,bluetoothBridge.association(id)))return;
 await bluetoothBridge.pairAgain(id,automatic);
}

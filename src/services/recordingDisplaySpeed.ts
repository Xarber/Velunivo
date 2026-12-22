// SPDX-License-Identifier: AGPL-3.0-only
import {getBluetoothPreferences} from '../bluetooth/preferences';
import {bluetoothBridge} from '../bluetooth/service';
import {rideSpeeds} from '../core/rideSpeed';
import type {Fix,NavigationOptions} from '../core/types';

export function recordingDisplaySpeed(preferredSpeed:NavigationOptions['preferredSpeed'],vehicleId:string,fix:Fix|null,now=Date.now()){
  const options={preferredSpeed,showBothSpeeds:false,showOtherSpeed:false};
  return rideSpeeds(options,getBluetoothPreferences(),vehicleId,fix,bluetoothBridge.getSnapshot(),now).primary?.kmh??null;
}

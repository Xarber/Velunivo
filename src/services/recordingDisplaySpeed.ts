// SPDX-License-Identifier: AGPL-3.0-only
import {getBluetoothPreferences} from '../bluetooth/preferences';
import {bluetoothBridge} from '../bluetooth/service';
import {rideSpeeds,type SpeedOptions} from '../core/rideSpeed';
import type {Fix} from '../core/types';

export function recordingDisplaySpeed(options:SpeedOptions,vehicleId:string,fix:Fix|null,now=Date.now()){
  return rideSpeeds(options,getBluetoothPreferences(),vehicleId,fix,bluetoothBridge.getSnapshot(),now).primary?.kmh??null;
}

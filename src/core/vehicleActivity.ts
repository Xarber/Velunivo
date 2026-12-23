// SPDX-License-Identifier: AGPL-3.0-only
import {M365_CONTROL_PLUGIN} from '../bluetooth/plugins/m365ControlPolicy';
import type {BluetoothPreferences} from '../bluetooth/preferences';
import type {Association,BridgeSnapshot} from '../bluetooth/types';
import {t} from '../i18n/core';
import {activityExtras} from './activityTelemetry';
import type {NavigationActivity} from './liveActivity';
import {distanceLeft} from './rideView';
import {ridingPromptProps} from './ridingPrompt';
import type {Vehicle} from './types';

/** An estimate based on observed full range, declared range or a fitted consumption rate.
 * Unknown, stale and synthetic charge values must never become distance estimates. */
export function remainingVehicleKm(vehicle:Vehicle,percent?:number){
 const rate=vehicle.energyCalibration?.percentPerKm;
 const km=vehicle.learnedRangeKm||vehicle.rangeKm||(rate&&rate>0?100/rate:undefined);
 if(!km||!Number.isFinite(km)||km<=0||percent==null||!Number.isFinite(percent)||percent<0||percent>100)return;
 return km*percent/100;
}

export function needsPairing(snapshot:BridgeSnapshot,association:Association|undefined){
 return !!association&&!association.simulated&&!snapshot.simulated&&snapshot.rePairRequired===true
  &&snapshot.vehicleId===association.vehicleId&&snapshot.device?.id===association.device.id
  &&association.pluginId===M365_CONTROL_PLUGIN&&snapshot.pluginId===association.pluginId;
}

// Preserve the same ActivityKit instance through the first few automatic
// retries. Connecting events must never extend the original deadline.
export const vehicleReconnectWindow=6000;
// iOS can update the existing instance on a Bluetooth wake. A new
// foreground presentation may be unavailable while the phone is locked.
export const backgroundReconnectWindow=vehicleReconnectWindow;
export function vehicleReconnectUntil(snapshot:BridgeSnapshot,backgroundIOS=false){
 const lost=snapshot.linkLostAt;
 if(lost&&snapshot.state!=='connected'&&!snapshot.simulated&&!snapshot.rePairRequired)
  return lost+(backgroundIOS?backgroundReconnectWindow:vehicleReconnectWindow);
}

export function vehicleActivityProps(snapshot:BridgeSnapshot,association:Association|undefined,vehicle:Vehicle,preferences:BluetoothPreferences,unit:'km'|'mi',inRide:boolean,now=Date.now(),backgroundIOS=false):NavigationActivity|undefined{
 if(!association||vehicle.id!==association.vehicleId||snapshot.vehicleId!==vehicle.id||snapshot.device?.id!==association.device.id||
  snapshot.pluginId!==association.pluginId||snapshot.simulated||association.simulated)return;
 const name=vehicle.name.trim().slice(0,60)||t('Connected vehicle');
 const empty={symbol:'arrow.up' as const,distance:'',arrival:'',minutes:'',remaining:'',updatedAt:now,vehicleName:name};
 if(needsPairing(snapshot,association))return {
  ...empty,vehicleStatus:'pairing',turn:t('Pair again. Toggle the headlight once to confirm.'),
  retryLabel:t('Retry now'),retryTarget:'vehicle-retry:'+encodeURIComponent(vehicle.id)
 };
 if(inRide)return;
 const until=vehicleReconnectUntil(snapshot,backgroundIOS);
 if(preferences.autoReconnect&&until&&now>=snapshot.linkLostAt!&&now<until){
  return {...empty,vehicleStatus:'reconnecting',reconnectUntil:until,turn:t('Reconnecting to Bluetooth…'),
   oldLabel:t('Disconnected'),updatedAt:snapshot.linkLostAt};
 }
 if(snapshot.state!=='connected')return;
 const {promptVehicleSymbol,promptLockEnabled,promptLockLabel,promptLockTarget}=ridingPromptProps(snapshot,vehicle.id,now,association.vehicleType);
 const extras=activityExtras(snapshot,preferences,vehicle.id,{sharing:false,viewers:0},now);
 const km=extras.batteryOld?undefined:remainingVehicleKm(vehicle,extras.batteryPercent);
 return {...empty,...extras,vehicleStatus:'connected',turn:name,promptVehicleSymbol,
  promptLockEnabled,promptLockLabel,promptLockTarget,remaining:km===undefined?'':'≈ '+distanceLeft(km*1000,unit)};
}

/** Send changes straight away and a sparse heartbeat to keep native stale indicators honest. */
export function vehicleActivityKey(props?:NavigationActivity){
 if(!props)return '';
 return JSON.stringify({...props,updatedAt:undefined,batteryUpdatedAt:undefined});
}

// SPDX-License-Identifier: AGPL-3.0-only
import {canPairVehicle,dashboardReading} from '../bluetooth/policy';
import {metricVisible,type BluetoothPreferences} from '../bluetooth/preferences';
import type {BridgeSnapshot} from '../bluetooth/types';
import {freshFix} from './rideView';
import type {Fix,NavigationOptions} from './types';

export type SpeedOptions=Pick<NavigationOptions,'preferredSpeed'|'showBothSpeeds'|'showOtherSpeed'>;
export type SpeedValue={source:'gps'|'dashboard';kmh:number;estimated:boolean;demo:boolean};
export type SpeedDisplay={
  primarySource:SpeedValue['source'];primary?:SpeedValue;
  secondarySource?:SpeedValue['source'];secondary?:SpeedValue;
  inTelemetry?:SpeedValue;
};

function measured(value:unknown):value is number {
  return typeof value==='number'&&Number.isFinite(value)&&value>=0;
}

/** Presentation only. Never feed an alternate speed into storage, routing,
 * wheel calibration or the controller's independent command checks. */
export function rideSpeeds(
  options:SpeedOptions,visibility:BluetoothPreferences,vehicleId:string,
  fix:Fix|null,snapshot:BridgeSnapshot|undefined,now:number,simulation=false,
):SpeedDisplay{
  const gps:SpeedValue|undefined=fix&&freshFix(fix,now)&&measured(fix.speed)
    ?{source:'gps',kmh:fix.speed*3.6,estimated:fix.speedSource==='estimated',demo:simulation}:undefined;
  const dashboardVisible=metricVisible(visibility,'speed');
  const dashboardAllowed=canPairVehicle(vehicleId)&&dashboardVisible&&
    (!simulation||!!snapshot?.simulated);
  const reading=snapshot&&dashboardAllowed?dashboardReading(snapshot,vehicleId,'speed',now):undefined;
  const dashboard:SpeedValue|undefined=reading&&reading.unit==='m/s'&&measured(reading.value)
    ?{source:'dashboard',kmh:reading.value*3.6,estimated:false,demo:reading.source==='simulator'}:undefined;
  const gpsFirst=options.preferredSpeed==='gps';
  const [preferred,other]=gpsFirst?[gps,dashboard]:[dashboard,gps];
  // The switch chooses a layout independently of the connection or demo
  // state. An unsupported reading can never populate its empty slot.
  const dual=options.showBothSpeeds&&dashboardVisible;
  // The chosen GPS slot can never inherit a dashboard value. Preserve the
  // default single-value dashboard's GPS fallback on unconnected vehicles.
  const primary=dual||gpsFirst?preferred:dashboard??gps;
  return {
    primarySource:primary?.source??(dual||dashboardAllowed?options.preferredSpeed:'gps'),
    primary,
    secondarySource:dual?(gpsFirst?'dashboard':'gps'):undefined,
    secondary:dual?other:undefined,
    inTelemetry:options.showOtherSpeed?other:undefined,
  };
}

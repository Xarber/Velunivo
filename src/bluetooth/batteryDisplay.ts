// SPDX-License-Identifier: AGPL-3.0-only
import {dashboardReading} from './policy';
import type {BridgeSnapshot} from './types';

type BatteryDisplay = Readonly<{percent:number;charging:boolean;simulated:boolean}>;

/** Filter telemetry before notifying React. This is presentation only.
 * Analytics and history still receive every original measurement. */
export function batteryDisplay(vehicleId:string,showCharging:boolean){
  let previous:BatteryDisplay|undefined;
  return (snapshot:BridgeSnapshot,now:number) => {
    const value=dashboardReading(snapshot,vehicleId,'batteryPercent',now)?.value;
    if(typeof value!=='number' || !Number.isFinite(value) || value<0 || value>100)return;
    const percent=Math.round(value);
    const charging=showCharging && dashboardReading(snapshot,vehicleId,'charging',now)?.value===true;
    const simulated=!!snapshot.simulated;
    if(previous?.percent!==percent || previous.charging!==charging || previous.simulated!==simulated){
      previous={percent,charging,simulated};
    }
    return previous;
  };
}

export function batterySymbol(percent:number,charging:boolean) {
  if(charging)return 'battery-charging-outline';
  if(percent>=87)return 'battery-full-outline';
  if(percent<=12)return 'battery-dead-outline';
  return 'battery-half-outline';
}

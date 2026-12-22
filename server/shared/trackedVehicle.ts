// SPDX-License-Identifier: AGPL-3.0-only
/** One real observation only. The account-scoped handle cannot be a radio
 * address, a serial, a secret or an arbitrary provider item identifier. */
export type VehicleObservation={
  handle:string;
  name:string;
  at:number;
  latitude:number;
  longitude:number;
  accuracy:number;
  battery?:number;
  rangeKm?:number;
  odometerKm?:number;
};
const keys=new Set(['handle','name','at','latitude','longitude','accuracy','battery','rangeKm','odometerKm']);
const between=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;

export function parseVehicleObservation(raw:unknown,now=Date.now()):VehicleObservation{
  const v=raw as VehicleObservation;
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.has(k))||
    typeof v.handle!=='string'||!/^[a-f0-9]{64}$/.test(v.handle)||
    typeof v.name!=='string'||!v.name.trim()||v.name.length>100||/[\p{Cc}]/u.test(v.name)||
    !Number.isSafeInteger(v.at)||!between(v.at,now-120000,now+10000)||
    !between(v.latitude,-90,90)||!between(v.longitude,-180,180)||!between(v.accuracy,.01,50)||
    (v.battery!==undefined&&(!Number.isInteger(v.battery)||!between(v.battery,0,100)))||
    (v.rangeKm!==undefined&&(v.battery===undefined||!between(v.rangeKm,0,10000)))||
    (v.odometerKm!==undefined&&!between(v.odometerKm,0,10000000)))throw new Error('422');
  return v;
}

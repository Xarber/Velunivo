// SPDX-License-Identifier: AGPL-3.0-only
import type {Association} from '../bluetooth/types';

type VehicleRef = {id:string};
// Keep the subscription output to one small, stable value per vehicle.
// No packet timing, sensor data or identifiers belong in the picker.
export function proximityAvailability(
  vehicles: readonly VehicleRef[],
  linkFor: (id:string)=>Pick<Association, 'simulated'|'vehicleId'|'pluginId'|'identity'>|undefined,
  connected: (id:string)=>boolean,
) {
  return vehicles.map(({id})=>{
    if(id==='sharing-scooter')return '-';
    const link=linkFor(id);
    if(!link || link.vehicleId!==id || link.simulated || link.pluginId!=='xiaomi-m365-v1' || !link.identity.serial)return '-';
    return connected(id)?'+':'o';
  }).join('');
}
export function proximityChoices<T extends VehicleRef>(
  vehicles:readonly T[], availability:string, selected:string | undefined, current:string,
) {
  const options=vehicles.filter((_,index)=>availability[index]==='+' || availability[index]==='o');
  const preferred=options.find(({id})=>id===(selected??current));
  const active=preferred ?? (selected===undefined && options.length===1 ? options[0] : undefined);
  return {options,active};
}

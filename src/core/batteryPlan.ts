// SPDX-License-Identifier: AGPL-3.0-only
import type {BridgeSnapshot} from '../bluetooth/types';
import {freshReading} from '../bluetooth/telemetry';
import type {Route, Vehicle} from './types';
import {routeEnergy} from './energy';

/** Revisit coordinates and elevation only when the trip or vehicle changes. */
export function batteryCosts(route: Route, vehicle: Vehicle, returnTrip = false, returnRoute?: Route) {
  if (vehicle.id === 'sharing-scooter') return null;
  const outbound = routeEnergy(route, vehicle);
  if (!outbound) return null;
  const reverse = returnTrip ? routeEnergy(returnRoute ?? {
    ...route,
    coordinates: [...route.coordinates].reverse(),
    elevation: route.elevation ? [...route.elevation].reverse() : undefined,
  }, vehicle) : null;
  const returnNeeded = reverse?.percent ?? 0;
  return {needed: outbound.percent + returnNeeded, returnNeeded, returnTrip, learned: !!vehicle.learnedRangeKm};
}

export function batteryReserve(cost: ReturnType<typeof batteryCosts>, available: number | null, reserve = 15) {
  if (!cost) return null;
  const charge = available !== null && Number.isFinite(available) && available >= 0 && available <= 100
    ? available : null;
  const margin = Math.max(0, Math.min(50, reserve));
  return {
    ...cost, available: charge, reserve: margin,
    remaining: charge === null ? null : charge - cost.needed,
    warning: cost.needed + margin > (charge ?? 100),
  };
}

export function batteryPlan(route: Route, vehicle: Vehicle, available: number | null, reserve = 15, returnTrip = false, returnRoute?: Route) {
  return batteryReserve(batteryCosts(route, vehicle, returnTrip, returnRoute), available, reserve);
}

export function connectedPlanningCharge(snapshot:BridgeSnapshot,vehicleId:string,now=Date.now()):number|null{if(vehicleId==='sharing-scooter'||snapshot.vehicleId!==vehicleId||snapshot.state!=='connected'||snapshot.simulated)return null;const r=freshReading(snapshot.fields,'batteryPercent',now);return r?.unit==='%'&&typeof r.value==='number'&&r.value>=0&&r.value<=100?r.value:null;}

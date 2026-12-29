// SPDX-License-Identifier: AGPL-3.0-only
import {percentile, type AdvancedAnalytics} from './advancedTelemetry';
import type {RecordedRide} from './recordings';

// The comparison panel and anomaly checks need a few numbers from each
// reference ride. Holding ten complete chart series also held every location.
type SummaryFields = 'rideId' | 'averageMovingKmh' | 'whPerKm' | 'quality' | 'temperatureChange' |
  'batteryDrop' | 'maxVehicleKmh' | 'duration' | 'speedCalibration' | 'gpsOdometer';

export type Comparison = Pick<AdvancedAnalytics, SummaryFields> & {
  medianTemperature?: number;
  medianBattery?: number;
  temperatureCovered: boolean;
  typicalStart?: number;
  typicalSag?: number;
  modesInUse: string;
};
export type ComparisonRide = {ride: RecordedRide; analytics: AdvancedAnalytics | Comparison};

export function comparisonOf(a: AdvancedAnalytics | Comparison): Comparison {
  if ('modesInUse' in a) return a;
  const temperatures: number[] = [];
  const charge: number[] = [];
  for (const point of a.series) {
    if (point.temperature !== undefined) temperatures.push(point.temperature);
    if (point.battery !== undefined) charge.push(point.battery);
  }
  const starts = a.benchmarks['20'];
  const sags = a.sag.filter(event => event.confidence === 'high');
  return {
    rideId: a.rideId, averageMovingKmh: a.averageMovingKmh, whPerKm: a.whPerKm, quality: a.quality,
    temperatureChange: a.temperatureChange, batteryDrop: a.batteryDrop, maxVehicleKmh: a.maxVehicleKmh,
    duration: a.duration, speedCalibration: a.speedCalibration, gpsOdometer: a.gpsOdometer,
    medianTemperature: percentile(temperatures, 0.5),
    medianBattery: percentile(charge, 0.5),
    temperatureCovered: temperatures.length > 0 && temperatures.length >= a.series.length * 0.8,
    typicalStart: starts?.length >= 3 ? percentile(starts.map(event => event.seconds), 0.5) : undefined,
    typicalSag: sags.length >= 3 ? percentile(sags.map(event => event.drop), 0.5) : undefined,
    modesInUse: Object.keys(a.modes).filter(mode => a.modes[mode].seconds > a.movingSeconds * 0.1).sort().join(','),
  };
}

function terrain(ride: RecordedRide) {
  return ride.energy?.ascentMeters === undefined || ride.meters < 500
    ? undefined : ride.energy.ascentMeters / (ride.meters / 1000);
}
function limit(ride: RecordedRide) {
  return Math.min(ride.vehicle.maxSpeed, ride.vehicle.ridingLimit);
}
function apart(a: number | undefined, b: number | undefined, tolerance: number) {
  return a !== undefined && b !== undefined && Math.abs(a - b) > tolerance;
}

// These conditions are available before loading a single GPS or BLE sample.
// Apply them to the same ten recent candidates, never to manual selections.
export function similarRoute(a: RecordedRide, b: RecordedRide) {
  if (a.id === b.id || a.vehicle.id !== b.vehicle.id || !(a.meters > 0) || !(b.meters > 0)) return false;
  if (Math.abs(b.meters / a.meters - 1) > 0.5 || Math.abs(limit(a) - limit(b)) > 1) return false;
  if (apart(a.vehicle.totalMassKg, b.vehicle.totalMassKg, 10)) return false;
  const x = terrain(a), y = terrain(b);
  return (x === undefined) === (y === undefined) && !apart(x, y, 15);
}

export function recentCandidates(ride: RecordedRide, a: AdvancedAnalytics, recent: RecordedRide[]) {
  if (!a.averageMovingKmh || a.quality.gps < 80) return [];
  const possible = recent.slice(0, 10).filter(peer => similarRoute(ride, peer));
  // Automatic efficiency needs three good electrical measurements. Every
  // other automatic historical comparison needs at least five peers.
  const minimum = a.whPerKm !== undefined && a.quality.electrical >= 80 ? 3 : 5;
  return possible.length < minimum ? [] : possible;
}

export function matchedRides<T extends ComparisonRide>(current: ComparisonRide, others: T[]) {
  const speed = current.analytics.averageMovingKmh;
  if (!speed || current.analytics.quality.gps < 80) return [];
  let reference: Comparison | undefined;
  return others.filter(({ride, analytics}) => {
    if (!similarRoute(current.ride, ride) || analytics.quality.gps < 80 || !analytics.averageMovingKmh ||
        Math.abs(analytics.averageMovingKmh / speed - 1) > 0.15) return false;
    reference ??= comparisonOf(current.analytics);
    const peer = comparisonOf(analytics);
    return reference.modesInUse === peer.modesInUse &&
      !apart(reference.medianTemperature, peer.medianTemperature, 8) &&
      !apart(reference.medianBattery, peer.medianBattery, 15);
  });
}

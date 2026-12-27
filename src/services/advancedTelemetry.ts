// SPDX-License-Identifier: AGPL-3.0-only
import {matchedRides, sensorReliability, type SensorQuality} from '../core/telemetryInsights';
import {
  analyzeTelemetry,
  type AdvancedAnalytics,
  type ElectricalSign,
  parseSpeedRanges,
} from '../core/advancedTelemetry';
import type {RecordedRide} from '../core/recordings';
import {rideSamples} from './rideHistory';
import {bluetoothBridge} from '../bluetooth/service';
import {getAppDataRevision} from './dataChange';

type Analysis = {analytics: AdvancedAnalytics; sensors?: SensorQuality[]};
const cache = new Map<string, {job: Promise<Analysis>; withSensors: boolean}>();

/** One raw read per detail request. Historic summaries don't need the more
 * expensive per-sensor audit. Never retain the raw track in this cache. */
async function compute(
  ride: RecordedRide,
  ranges: string | undefined,
  benchmarks: string | undefined,
  withSensors: boolean
) {
  const samples = await rideSamples(ride);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const sign = ride.bluetooth?.pluginId
    ? bluetoothBridge.registry.get(ride.bluetooth.pluginId)?.capabilities.electricalSign
    : undefined;
  const analytics = analyzeTelemetry(ride, samples, {
    electricalSign: sign as ElectricalSign,
    speedRanges: parseSpeedRanges(ranges),
    benchmarks: benchmarks
      ? benchmarks
          .split(',')
          .map(Number)
          .filter((v) => v > 0 && v <= 100)
          .slice(0, 6)
      : undefined,
  });
  if (!withSensors) return {analytics};
  await new Promise((resolve) => setTimeout(resolve, 0));
  return {analytics, sensors: sensorReliability(ride, samples)};
}
function analysis(
  ride: RecordedRide,
  ranges: string | undefined,
  benchmarks: string | undefined,
  withSensors: boolean
) {
  const key = JSON.stringify([
    getAppDataRevision(),
    ride.id,
    ride.vehicle.id,
    ride.samples,
    ride.lastFixAt,
    ride.endedAt,
    ride.meters,
    ride.bluetooth?.pluginId,
    ride.bluetooth?.endBattery,
    ride.batteryUsagePercent,
    ranges,
    benchmarks,
  ]);
  const existing = cache.get(key);
  if (existing && (!withSensors || existing.withSensors)) return existing.job;
  const job = compute(ride, ranges, benchmarks, withSensors);
  cache.set(key, {job, withSensors});
  if (cache.size > 6) cache.delete(cache.keys().next().value!);
  job.catch(() => {
    if (cache.get(key)?.job === job) cache.delete(key);
  });
  return job;
}
export async function advancedRideAnalytics(ride: RecordedRide, ranges?: string, benchmarks?: string) {
  return (await analysis(ride, ranges, benchmarks, false)).analytics;
}
export function rideAnalysisWithSensors(ride: RecordedRide, ranges?: string, benchmarks?: string) {
  return analysis(ride, ranges, benchmarks, true);
}
export function comparableEfficiency(
  current: RecordedRide,
  analytics: AdvancedAnalytics,
  others: {ride: RecordedRide; analytics: AdvancedAnalytics}[]
) {
  if (analytics.whPerKm === undefined || analytics.quality.electrical < 80 || !analytics.averageMovingKmh)
    return null;
  const matches = matchedRides({ride: current, analytics}, others).filter(
    ({analytics: a}) => a.whPerKm !== undefined && a.whPerKm > 0 && a.quality.electrical >= 80
  );
  if (matches.length < 3) return null;
  const mean = matches.reduce((n, v) => n + v.analytics.whPerKm!, 0) / matches.length;
  return {
    rides: matches.length,
    mean,
    changePercent: (analytics.whPerKm / mean - 1) * 100,
    terrainKnown: current.energy?.ascentMeters !== undefined,
  };
}

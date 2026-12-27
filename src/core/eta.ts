// SPDX-License-Identifier: AGPL-3.0-only
import {segmentDetails} from './routeDetails';
import {firstAtOrAfter, routeLengths} from './geo';
import type {Profile, Route} from './types';

// The camera, dashboard and route picker ask for the same ETA on each fix.
// Keep only one timing curve per immutable route, never per GPS reading.
interface Timing {
  lengths: number[];
  details: Route['details'];
  cruise: number;
  elapsed: Float64Array;
}
const timings = new WeakMap<Route, Timing>();

function travelTime(route: Route, cruise: number, lengths: number[]) {
  const cached = timings.get(route);
  if (cached?.lengths === lengths && cached.details === route.details && cached.cruise === cruise) {
    return cached.elapsed;
  }
  const speeds = segmentDetails(route, 'average_speed');
  const limits = segmentDetails(route, 'max_speed');
  const roads = segmentDetails(route, 'road_class');
  const surfaces = segmentDetails(route, 'surface');
  const elapsed = new Float64Array(lengths.length);
  for (let i = 0; i + 1 < lengths.length; i++) {
    const speed = Number(speeds[i]), limit = Number(limits[i]), road = roads[i];
    const context = road === 'LIVING_STREET' ? 10 : road === 'PATH' || road === 'CYCLEWAY' ? 18 : Infinity;
    const rough = ['GRAVEL', 'GROUND', 'SAND', 'DIRT', 'COBBLESTONE'].includes(String(surfaces[i])) ? 12 : Infinity;
    const actual = Math.max(1, Math.min(cruise, speed > 0 ? speed : Infinity, limit > 0 ? limit : Infinity, context, rough));
    elapsed[i + 1] = elapsed[i] + (lengths[i + 1] - lengths[i]) / (actual / 3.6);
  }
  timings.set(route, {lengths, details: route.details, cruise, elapsed});
  return elapsed;
}

export function estimate(route: Route, profile: Profile, from = 0) {
  const cap = Math.max(1, Math.min(profile.maxSpeed, profile.ridingLimit));
  const learned = Number.isFinite(profile.learnedSpeedKmh) && (profile.learnedRideCount ?? 0) >= 3 && profile.learnedSpeedKmh! >= 2;
  const cruise = learned ? Math.min(cap, profile.learnedSpeedKmh!) : cap * Math.max(0.2, Math.min(1, profile.cruiseFactor));
  const lengths = routeLengths(route.coordinates);
  const end = lengths.length - 1;
  const position = Number.isNaN(from) ? lengths[end] : Math.max(0, from);
  const meters = Math.max(0, lengths[end] - position);
  let seconds = 0;
  if (meters > 0) {
    const elapsed = travelTime(route, cruise, lengths);
    const i = firstAtOrAfter(lengths, position);
    seconds = elapsed[end] - elapsed[i];
    // Interpolate only the partly travelled segment. Exact matches (including
    // repeated coordinates) have no fractional interval to divide by.
    if (i > 0 && lengths[i] > position) {
      seconds += (elapsed[i] - elapsed[i - 1]) * ((lengths[i] - position) / (lengths[i] - lengths[i - 1]));
    }
  }
  let turns = 0;
  for (const step of route.steps) {
    if (step.sign !== 0 && step.sign !== 4 && lengths[step.index] > from) turns++;
  }
  // Assumed stop + acceleration loss per maneuver, not traffic prediction.
  if (!learned) seconds += turns * (profile.stopDelay + cruise / 3.6 / Math.max(0.1, profile.acceleration) / 2);
  return { learned: !!learned, meters, minimumSeconds: meters / (cap / 3.6), seconds, cap, turns };
}
export const minutes = (s: number) => `${Math.max(1, Math.ceil(s / 60))} min`;
export const km = (m: number) => `${(m / 1000).toFixed(1)} km`;

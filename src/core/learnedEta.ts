import {RecordedRide, RideSample} from './recordings';
import {Vehicle} from './types';
import {distance} from './geo';
export interface RidePace {
  id: string;
  vehicleId: string;
  cap: number;
  meters: number;
  seconds: number;
}
// Retain stops, exclude inaccurate fixes, jumps and paused/background gaps.
export function paceMeter(ride: RecordedRide) {
  let meters = 0,
    seconds = 0;
  let previous: RideSample['fix'] | undefined;
  const cap = Math.min(ride.vehicle.maxSpeed, ride.vehicle.ridingLimit);
  function add(samples: readonly RideSample[]) {
    for (const {fix: b} of samples) {
      const a = previous;
      previous = b;
      if (!a) continue;
      const dt = (b.timestamp - a.timestamp) / 1000;
      if (
        ![a.accuracy, b.accuracy].every((x) => Number.isFinite(x) && x >= 0 && x <= 35) ||
        !Number.isFinite(dt) ||
        dt <= 0 ||
        dt > 15
      )
        continue;
      const d = distance(a.coordinate, b.coordinate);
      if (!Number.isFinite(d) || (d / dt) * 3.6 > Math.max(60, cap * 1.8)) continue;
      meters += d;
      seconds += dt;
    }
  }
  function result(): RidePace | null {
    if (!['finished', 'arrived'].includes(ride.status) || !Number.isFinite(cap) || cap <= 0) return null;
    return meters >= 200 && seconds >= 60 && (meters / seconds) * 3.6 >= 2
      ? {id: ride.id, vehicleId: ride.vehicle.id, cap, meters, seconds}
      : null;
  }
  return {add, result};
}
export function measuredPace(ride: RecordedRide, samples: RideSample[]) {
  const meter = paceMeter(ride);
  meter.add(samples);
  return meter.result();
}

export function savedPace(ride: RecordedRide): RidePace | null | undefined {
  const pace = ride.etaPaceV1;
  if (pace === undefined || pace === null) return pace;
  const cap = Math.min(ride.vehicle.maxSpeed, ride.vehicle.ridingLimit);
  if (
    pace.id !== ride.id ||
    pace.vehicleId !== ride.vehicle.id ||
    pace.cap !== cap ||
    !Number.isFinite(cap) ||
    cap <= 0 ||
    !Number.isFinite(pace.seconds) ||
    !Number.isFinite(pace.meters) ||
    pace.meters < 200 ||
    pace.seconds < 60 ||
    pace.seconds > 15 * (ride.samples - 1) ||
    (pace.meters / pace.seconds) * 3.6 < 2 ||
    (pace.meters / pace.seconds) * 3.6 > Math.max(60, cap * 1.8)
  )
    return undefined;
  return pace;
}

export const paceWindow = 20;
export function learnedPace(records: RidePace[], vehicle: Vehicle) {
  const cap = Math.min(vehicle.maxSpeed, vehicle.ridingLimit);
  const recent = records
    .filter((r) => r.vehicleId === vehicle.id && Math.abs(r.cap - cap) < 0.5)
    .slice(0, paceWindow);
  if (recent.length < 3) return null;
  const meters = recent.reduce((s, r) => s + r.meters, 0),
    seconds = recent.reduce((s, r) => s + r.seconds, 0);
  return {speedKmh: Math.min(cap, (meters / seconds) * 3.6), count: recent.length};
}

/** Uses the same archive order and strict speed-cap tolerance as learnedPace.
 * Skip unrelated vehicles before any sample I/O. Stop only after 20 valid
 * results, since a poor GPS track must not displace a useful older ride. */
export async function readPaceWindow(
  rides: readonly RecordedRide[],
  vehicleId: string,
  cap: number,
  read: (
    ride: RecordedRide,
    cancelled: () => boolean
  ) => Promise<RideSample[] | RidePace | null | undefined>,
  cache: WeakMap<RecordedRide, RidePace | null>,
  cancelled: () => boolean
) {
  const window: RidePace[] = [];
  for (const ride of rides) {
    if (cancelled()) break;
    if (
      ride.vehicle.id !== vehicleId ||
      !['finished', 'arrived'].includes(ride.status) ||
      !(Math.abs(Math.min(ride.vehicle.maxSpeed, ride.vehicle.ridingLimit) - cap) < 0.5)
    )
      continue;
    let pace = cache.get(ride);
    if (pace === undefined) {
      try {
        pace = savedPace(ride);
        if (pace === undefined) {
          const value = await read(ride, cancelled);
          if (cancelled()) break;
          // An interrupted read may be repaired by a later sync. Do not retain it.
          if (value === undefined || (Array.isArray(value) && value.length !== ride.samples)) continue;
          pace = Array.isArray(value) ? measuredPace(ride, value) : value;
        }
        cache.set(ride, pace);
      } catch {
        continue;
      }
    }
    if (!pace) continue;
    window.push(pace);
    if (window.length === paceWindow) break;
  }
  return window;
}

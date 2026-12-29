// SPDX-License-Identifier: AGPL-3.0-only
import {paceWindow, readPaceWindow, savedPace, type RidePace} from './learnedEta';
import type {RecordedRide} from './recordings';
import type {ArchiveStorage} from './rideArchive';

export const paceWindowKey = 'local-eta-window-v1';
export const paceSourceKey = 'local-eta-generation-v1';
const capacity = 3 * paceWindow;
const characterLimit = 65536;

// Include this invalidation with the storage write, never with the wire data.
// A slow tab finishing after an import cannot populate the new generation.
export function resetLocalPaces(): [string,string][] {
  return [[paceSourceKey, Date.now() + '-' + Math.random()], [paceWindowKey, '']];
}

function fingerprint(r: RecordedRide) {
  return JSON.stringify([r.id, r.vehicle.id, r.vehicle.maxSpeed, r.vehicle.ridingLimit,
    r.startedAt, r.endedAt, r.lastFixAt, r.meters, r.samples, r.chunks, r.pathCleanupVersion]);
}

type Pair = [number, number] | null;
async function restore(storage: Pick<ArchiveStorage, 'multiGet'>) {
  const values = new Map(await storage.multiGet([paceSourceKey, paceWindowKey]));
  const generation = values.get(paceSourceKey);
  const items = new Map<string, Pair>();
  const raw = values.get(paceWindowKey);
  if (raw && raw.length <= characterLimit) {
    try {
      const entry = JSON.parse(raw);
      if (entry?.generation === generation && Array.isArray(entry.items)) {
        for (const pair of entry.items.slice(-capacity)) {
          if (!Array.isArray(pair) || typeof pair[0] !== 'string') continue;
          const value = pair[1];
          if (value === null || (Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)))
            items.set(pair[0],value);
        }
      }
    } catch { /* Recompute from the archive after an interrupted cache write. */ }
  }
  return {generation, items};
}

/** Ordinary rides already have etaPaceV1. Read the device cache only on
 * encountering an older eligible ride, never on a new install or fresh ride. */
export async function readLocalPaces(
  storage: Pick<ArchiveStorage, 'multiGet' | 'setItem'>,
  rides: readonly RecordedRide[],
  vehicleId: string,
  cap: number,
  read: ((ride: RecordedRide, cancelled: () => boolean) => Promise<RidePace | null | undefined>) | null,
  cancelled: () => boolean
) {
  let snapshot: Awaited<ReturnType<typeof restore>> | null | undefined;
  // A null reader is the startup path. A partial window would bias the
  // estimate toward rides already cached, so stop at the first missing one.
  let deferred = false;
  let changed = false;
  async function legacy(ride: RecordedRide) {
    if (snapshot === undefined) snapshot = await restore(storage).catch(() => null);
    if (cancelled()) return;
    const key = fingerprint(ride);
    const cached = snapshot?.items.get(key);
    if (cached === null) return null;
    if (cached) {
      const derived = savedPace({...ride, etaPaceV1: {
        id: ride.id, vehicleId, cap: Math.min(ride.vehicle.maxSpeed,ride.vehicle.ridingLimit),
        meters: cached[0], seconds: cached[1],
      }});
      if (derived) return derived;
    }
    if (!read) {
      deferred = true;
      return;
    }
    const pace = await read(ride, cancelled);
    if (snapshot && pace !== undefined && !cancelled() && key.length <= 640) {
      changed = true;
      snapshot.items.set(key, pace && [pace.meters, pace.seconds]);
      if (snapshot.items.size > capacity) snapshot.items.delete(snapshot.items.keys().next().value!);
    }
    return pace;
  }
  const paces = await readPaceWindow(rides,vehicleId,cap,legacy,new WeakMap(),()=>deferred||cancelled());
  if (deferred) return [];
  if (changed && snapshot && !cancelled()) {
    const raw = JSON.stringify({generation:snapshot.generation,items:[...snapshot.items]});
    if (raw.length <= characterLimit) await storage.setItem(paceWindowKey, raw).catch(() => {});
  }
  return paces;
}

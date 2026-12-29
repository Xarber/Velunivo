// SPDX-License-Identifier: AGPL-3.0-only
import type {AdvancedAnalytics} from './advancedTelemetry';
import {comparisonOf, type Comparison} from './rideComparison';
import type {RecordedRide} from './recordings';

type Report = {analytics: AdvancedAnalytics};
type Compute<T extends Report> = (
  ride: RecordedRide, ranges: string | undefined, benchmarks: string | undefined, withSensors: boolean
) => Promise<T>;

/**
 * An archive row keeps its identity until a write replaces its summary. The
 * epoch also catches imports which replace samples under the same summary.
 * Cache numbers for comparisons. Release chart points and locations as soon
 * as a background comparison or historical trend finishes.
 */
export function createAnalysisReader<T extends Report>(compute: Compute<T>, revision: () => number) {
  type Job = {key: string; sensors: boolean; work: Promise<T>};
  const pending = new WeakMap<RecordedRide, Job>();
  const peers = new WeakMap<RecordedRide, {key: string; value: Comparison}>();
  let latest: {ride: RecordedRide; key: string; value: T} | undefined;
  const version = (ranges?: string, starts?: string) => JSON.stringify([revision(), ranges, starts]);

  function read(ride: RecordedRide, ranges?: string, starts?: string, sensors = false): Promise<T> {
    const key = version(ranges, starts);
    const cacheable = ride.status !== 'recording';
    if (cacheable && latest?.ride === ride && latest.key === key) return Promise.resolve(latest.value);
    const running = pending.get(ride);
    if (cacheable && running?.key === key && (!sensors || running.sensors)) return running.work;
    const work = compute(ride, ranges, starts, sensors);
    if (!cacheable) return work;
    pending.set(ride, {key, sensors, work});
    const clear = () => {
      if (pending.get(ride)?.work === work) pending.delete(ride);
    };
    void work.then(value => {
      if (pending.get(ride)?.work !== work) return;
      clear();
      if (key !== version(ranges, starts)) return;
      if (sensors) {
        // Keep only one normal-sized detail view for back-and-forth navigation.
        latest = value.analytics.series.length <= 12000 ? {ride, key, value} : undefined;
      }
    }, clear);
    return work;
  }

  async function compare(ride: RecordedRide, ranges?: string, starts?: string) {
    const key = version(ranges, starts);
    const cached = peers.get(ride);
    if (ride.status !== 'recording' && cached?.key === key) return cached.value;
    const result = await read(ride, ranges, starts);
    const value = comparisonOf(result.analytics);
    if (ride.status !== 'recording' && key === version(ranges, starts)) peers.set(ride, {key, value});
    return value;
  }
  return {read, compare};
}

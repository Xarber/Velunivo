// SPDX-License-Identifier: AGPL-3.0-only
import {welcomeKey,releaseKey,launchInfo} from './firstRun';
import type {RecordedRide} from './recordings';

export const startupKeys = ['profile-v1', 'vehicles-v1', 'navigation-v1', 'places-v1',welcomeKey,releaseKey] as const;
type StartupKey = (typeof startupKeys)[number];
type StartupStorage = {
  multiGet(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
};

/** Don't turn a short or failed read into a clean install. Some adapters
 * return rows in storage order rather than the order we requested them. */
export async function readStartupData(storage: StartupStorage) {
  const values = new Map(await storage.multiGet(startupKeys));
  function required(key: StartupKey) {
    const value = values.get(key);
    if (value === undefined) throw new Error('Incomplete startup read');
    return value;
  }
  return {
    legacyProfile: required('profile-v1'),
    garage: required('vehicles-v1'),
    navigation: required('navigation-v1'),
    places: required('places-v1'),
    launch: launchInfo(required(welcomeKey),required(releaseKey),!!required('vehicles-v1')),
    markWelcomePending:required(welcomeKey)===null&&!required('vehicles-v1'),
  };
}

/** Consume this reference once. Do not retain a second serialized copy of
 * every vehicle photo after the first commit. A migration still writes. */
export function initialWrite(
  originals: Partial<Record<'garage' | 'navigation' | 'places', string | null>>,
  key: 'garage' | 'navigation' | 'places',
  value: unknown
) {
  const json = JSON.stringify(value);
  const same = originals[key] === json;
  delete originals[key];
  return same ? null : json;
}

export function stableRides(current: RecordedRide[], next: RecordedRide[]) {
  return current.length === next.length && current.every((ride, i) => ride === next[i]) ? current : next;
}

import type { AccountProfile } from '../core/accountProfile';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {accountRequest as request} from './accountSession';
import { reverseAreaName } from './api';
import { isRideLocked } from './rideLock';
import { retryAccountConflict, validRevision } from '../core/accountReconcile';
import { recordedRides } from './rideHistory';

export const categories = ['recent-neighborhoods', 'ride-insights'] as const;
export type Category = typeof categories[number];
type Summary = string[] | { rides: number; kilometers: number; minutes: number };
export type SummaryRecord = { revision: number; data: Summary };

export {accountRequest as request} from './accountSession';

async function makeSummary(category: Category): Promise<Summary> {
  const now = Date.now();
  const rides = (await recordedRides()).filter(ride =>
    (ride.status === 'finished' || ride.status === 'arrived') &&
    ride.endedAt && ride.endedAt <= now && now - ride.endedAt <= 30 * 86_400_000);
  if (category === 'ride-insights') {
    return {
      rides: rides.length,
      kilometers: Math.round(rides.reduce((total, ride) => total + ride.meters, 0) / 1000),
      minutes: Math.round(rides.reduce((total, ride) => total + Math.max(0, ride.endedAt! - ride.startedAt), 0) / 60_000),
    };
  }
  const names = new Set<string>();
  const endpoints = rides.sort((a, b) => b.endedAt! - a.endedAt!).flatMap(ride => ride.end ? [ride.end] : []);
  // Send only coarse endpoints after the user explicitly chooses neighborhood sync.
  for (const endpoint of endpoints.slice(0, 8)) {
    const [lon, lat] = endpoint.map(value => Number(value.toFixed(2)));
    const name = await reverseAreaName([lon, lat, lon, lat]);
    if (name && name.length <= 80) names.add(name);
  }
  return [...names];
}

export type AccountStatus = {
  enabled: boolean;
  persistentSignIn?: boolean;
  canSync?: boolean;
  canTrack?: boolean;
  portableSync?: boolean;
  webPairingAccess?: boolean;
  signedIn: boolean;
  binding?: string;
  account?: string;
  profile?: AccountProfile & { email?: string; age_range?: string; verified?: boolean; administrator?: boolean };
};

export function consentKey(account: string, category: Category) {
  return `velunivo:account-sync:${account}:${category}`;
}

export async function readSummary(category: Category, binding?: string): Promise<SummaryRecord | null> {
  try { return await (await request('summary/' + category, binding ? { headers: { 'X-Sync-Binding': binding } } : undefined)).json(); }
  catch (error) {
    if ((error as Error).message === '404') return null;
    throw error;
  }
}

export async function syncSummaries(status: AccountStatus, ridesRevision?:number) {
  if (!status.signedIn || !status.canSync || !status.account || !status.binding) return 0;
  const binding=status.binding;
  let completed=0;
  for (const category of categories) {
    if(isRideLocked())throw new Error('423');
    const key = consentKey(status.account, category);
    const saved = await AsyncStorage.getItem(key);
    if (saved?.startsWith('paused:')) continue;
    const approved = saved ?? '0';
    const remote = await readSummary(category, status.binding);
    const revision = remote?.revision ?? 0;
    if(remote&&!validRevision(revision))throw new Error('502');
    completed++;
    // Only a merged set of rides can replace another device's aggregate.
    // Summary-only devices keep the last shared copy when it is newer.
    if (!ridesRevision && String(revision) !== approved) continue;
    const data = await makeSummary(category);
    if(isRideLocked())throw new Error('423');
    if(ridesRevision&&remote&&JSON.stringify(data)===JSON.stringify(remote.data)&&await AsyncStorage.getItem(key)===saved){
      await AsyncStorage.setItem(key,String(revision));
      continue;
    }
    if (await AsyncStorage.getItem(key) !== saved ||
        JSON.stringify(data) === JSON.stringify(remote?.data)) continue;
    const empty = Array.isArray(data) ? data.length === 0 : data.rides === 0;
    if (!remote && empty) continue;
    // Two phones may finish the same ride index together. Re-read only
    // this summary on a collision. Keep the original rides revision so the
    // server cannot accept an aggregate for a superseded set of rides.
    await retryAccountConflict(async attempt=>{
      const latest=attempt?await readSummary(category,status.binding):remote;
      if(latest&&!validRevision(latest.revision))throw new Error('502');
      const expected=latest?.revision??0;
      if(!ridesRevision&&expected!==revision)return;
      if(isRideLocked())throw new Error('423');
      if(await AsyncStorage.getItem(key)!==saved)return;
      if(latest&&JSON.stringify(data)===JSON.stringify(latest.data)){
        await AsyncStorage.setItem(key,String(expected));return;
      }
      const result = await (await request('summary/' + category, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json', 'X-Sync-Binding': binding,
          ...(ridesRevision?{'X-Rides-Revision':String(ridesRevision)}:{}),
          'If-Match': `"${expected}"`,
        },
        body: JSON.stringify(data),
      })).json();
      if(!validRevision(result.revision)||result.revision<=expected)throw new Error('502');
      if (await AsyncStorage.getItem(key) === saved) {
        await AsyncStorage.setItem(key, String(result.revision));
      }
    });
  }
  return completed;
}

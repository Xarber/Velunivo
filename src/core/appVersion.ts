import identity from './buildIdentity.generated.json';
import {version} from '../../package.json';
// Metro embeds EXPO_PUBLIC values in the JS bundle, independent of a cached native Expo manifest.
export const APP_VERSION = process.env.EXPO_PUBLIC_APP_VERSION || version;

// Metro embeds the CI revision in each native/web bundle; no secrets are included.
const revision =
  process.env.EXPO_PUBLIC_COMMIT_SHA || (identity.version === APP_VERSION ? identity.commit : null);
export const APP_COMMIT = revision && /^[a-f0-9]{40}$/i.test(revision) ? revision.toLowerCase() : null;

export type BuildRecord = {
  channel: 'stable' | 'prerelease' | 'recorded' | 'development';
  date?: string;
};
type Generated = {archive?: Record<string, BuildRecord>};
export function buildRecord(version: string, source: Generated = identity as Generated): BuildRecord {
  const known = source.archive;
  if (known && Object.hasOwn(known, version)) return known[version];
  return {channel: version === APP_VERSION ? 'development' : 'recorded'};
}

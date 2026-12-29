// SPDX-License-Identifier: AGPL-3.0-only
export type IntroductionKind = 'welcome' | 'news';
export type LaunchInfo = {
  welcomed: boolean;
  existingData: boolean;
  seen: string[];
};
export const welcomeKey = 'welcome-seen-v1';
export const releaseKey = 'release-seen-v1';

export function seenReleases(raw: string | null): string[] {
  try {
    const values: unknown = JSON.parse(raw || '[]');
    return Array.isArray(values)
      ? values.filter((x): x is string => typeof x === 'string').slice(-100)
      : [];
  } catch {
    return [];
  }
}

export function launchInfo(
  welcome: string | null,
  releases: string | null,
  hasGarage: boolean
): LaunchInfo {
  return {
    welcomed: welcome === 'true',
    // Existing installs can predate the tour. A pending welcome is different
    // from one of those installs even if default vehicles are already present.
    existingData: hasGarage && welcome !== 'pending',
    seen: seenReleases(releases),
  };
}

export function initialIntroduction(
  welcomed: boolean,
  existingData: boolean,
  seen: string[],
  version: string
): IntroductionKind | null {
  return !welcomed && !existingData ? 'welcome' : !seen.includes(version) ? 'news' : null;
}

/**
 * The automatic, opaque welcome covers the entire home screen. Do not mount
 * its map until dismissal. News and a manually replayed tour keep the current
 * map and camera. Restored rides and other destinations do their own loading.
 */
export function deferHomeMap(ready: boolean, automatic: IntroductionKind | null, home: boolean, riding: boolean) {
  return home && !riding && (!ready || automatic === 'welcome');
}

/** Start with this release. Include at most one highlight for each skipped
 * release while space remains. Never advertise changes absent from the archive. */
export function announcementItems<T extends {title: string; text: string; icon?: string}>(
  releases: readonly {version: string; items: readonly T[]}[],
  version: string,
  seen: readonly string[]
) {
  const start = releases.findIndex((item) => item.version === version);
  if (start < 0) return [];
  const usable = (item: T) => item.title.trim() && item.text.trim();
  const items = releases[start].items.filter(usable).slice(0, 3);
  if (!items.length || !seen.length || seen.includes(version)) return items;
  const last = releases.findIndex((entry, i) => i > start && seen.includes(entry.version));
  for (let i = start + 1; i < last && items.length < 3; i++) {
    const candidate = releases[i].items.find(
      (next) =>
        usable(next) &&
        !items.some((item) => item.title === next.title || (next.icon && item.icon === next.icon))
    );
    if (candidate) items.push(candidate);
  }
  return items;
}

type IntroStorage = {
  getItem(key: string): Promise<string | null>;
  multiSet(entries: [string, string][]): Promise<unknown>;
};

/** Never put disk I/O in the way of closing the presentation. */
export async function acknowledgeIntroduction(
  storage: IntroStorage,
  kind: IntroductionKind,
  version: string
) {
  const seen = seenReleases(await storage.getItem(releaseKey));
  const updates: [string, string][] = [
    [releaseKey, JSON.stringify([...seen.filter((v) => v !== version), version].slice(-100))],
  ];
  if (kind === 'welcome') updates.push([welcomeKey, 'true']);
  await storage.multiSet(updates);
}

/** Preview location is UI-only. A permission alert may transiently set iOS
 * to inactive. Don't tear down a pending request and immediately ask again. */
export function previewLifecycle(start: () => void, stop: () => void) {
  let started = false;
  return (state: string | null) => {
    if (state === 'active' && !started) {
      started = true;
      start();
    } else if (state === 'background' && started) {
      started = false;
      stop();
    }
  };
}

export function sharePermissionRequest<T>(request: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return () => {
    if (!pending)
      pending = Promise.resolve()
        .then(request)
        .finally(() => {
          pending = undefined;
        });
    return pending;
  };
}

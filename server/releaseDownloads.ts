// SPDX-License-Identifier: AGPL-3.0-only
// Only public, uploaded device packages from the actual Velunivo repository.
// The host shares one unauthenticated GitHub request across landing visits.
const repo = 'Xarber/Velunivo';
const base = 'https://github.com/' + repo + '/releases/';
const refresh = 10 * 60_000;
const staleLimit = 24 * 60 * 60_000;
type Download = { platform: 'ios' | 'android'; url: string; size: number };
type Published = { version: string; downloads: Download[] };

export function publishedDownloads(input: unknown): Published | undefined {
  if (!input || typeof input !== 'object') return;
  const r = input as Record<string, unknown>, tag = r.tag_name;
  if (typeof tag !== 'string' || !/^v\d+\.\d+\.\d+$/.test(tag) || r.draft !== false ||
      r.prerelease !== false || r.html_url !== base + 'tag/' + tag || !Array.isArray(r.assets)) return;
  const downloads: Download[] = [];
  for (const asset of r.assets) {
    if (!asset || asset.state !== 'uploaded' || typeof asset.name !== 'string' ||
        !/^[\w.-]+\.(?:ipa|apk)$/i.test(asset.name) || !Number.isSafeInteger(asset.size) || asset.size <= 0 ||
        asset.browser_download_url !== base + 'download/' + tag + '/' + asset.name) continue;
    const platform = /\.ipa$/i.test(asset.name) ? 'ios' : 'android';
    // Multiple builds for one platform require a human choice on GitHub.
    if (downloads.some(d => d.platform === platform)) return;
    downloads.push({ platform, url: asset.browser_download_url, size: asset.size });
  }
  if (downloads.length) return { version: tag.slice(1), downloads };
}

export function latestDownloads(request = fetch, now = Date.now) {
  let saved: Published | undefined, refreshedAt = 0, retryAt = 0, etag = '';
  let pending: Promise<void> | undefined;
  async function load() {
    try {
      const response = await request('https://api.github.com/repos/' + repo + '/releases/latest', {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Velunivo-downloads',
          ...(etag ? { 'If-None-Match': etag } : {}) },
        signal: AbortSignal.timeout(6000),
      });
      if (response.status === 304 && saved) {
        refreshedAt = now();
      } else if (response.ok || response.status === 404) {
        // An unpublished or incomplete release invalidates the old links.
        saved = response.ok ? publishedDownloads(await response.json()) : undefined;
        refreshedAt = now();
        etag = saved ? response.headers.get('etag') ?? '' : '';
      } else throw new Error('release unavailable');
      retryAt = now() + refresh;
    } catch { retryAt = now() + 60_000; }
  }
  return async () => {
    if (now() >= retryAt) {
      pending ??= load().finally(() => { pending = undefined; });
      await pending;
    }
    const age = now() - refreshedAt;
    if (saved && age >= 0 && age < staleLimit) return { ...saved, stale: age >= refresh };
  };
}

// SPDX-License-Identifier: AGPL-3.0-only
import {APP_VERSION} from '../core/appVersion';
import {requestJson} from './request';

export const providerBusy = 'Public service is busy. Wait a moment and try again.';
export const searchUnavailable = 'Address search unavailable';
const searchBounds = 'Enter an address or place between 3 and 200 characters.';

export function searchMessage(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  return message === providerBusy || message === searchBounds ? message : searchUnavailable;
}

/** Never impersonate a browser. Identify this app, without an installation or account identifier. */
export function publicMapHeaders(native: boolean) {
  return {
    Accept: 'application/json',
    ...(native ? {'User-Agent': `Velunivo/${APP_VERSION} (+https://velunivo.xcenter.it/)`} : {}),
  };
}

export async function offlineSearch<T>(
  query: string,
  error: unknown,
  signal: AbortSignal | undefined,
  lookup: (q: string) => Promise<T[]>,
) {
  if (signal?.aborted) throw error;
  const local = await lookup(query).catch(() => []);
  if (signal?.aborted) throw error;
  if (local.length) return local;
  throw new Error(searchMessage(error));
}

// A slow elevation lookup must not block an address lookup. Keep the existing
// cooldown for each public service, including on throttling and timeouts.
export function publicMapClient(native: boolean, request = requestJson, cooldownMs = 1000) {
  const queues = new Map<string, Promise<void>>();
  const cache = new Map<string, {until: number; body: any}>();
  return async function publicJson(url: string, payload?: unknown, signal?: AbortSignal) {
    const host = new URL(url).origin;
    const json = payload === undefined ? undefined : JSON.stringify(payload);
    const id = url + '\n' + (json ?? '');
    const cached = () => {
      const match = cache.get(id);
      return match && match.until > Date.now() ? match.body : undefined;
    };
    if (signal?.aborted) throw new Error('Search cancelled');
    const hit = cached();
    if (hit !== undefined) return hit;
    const previous = queues.get(host);
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    queues.set(host, next);
    if (previous) await previous;
    const advance = () => {
      if (queues.get(host) === next) queues.delete(host);
      release();
    };
    let sent = false;
    try {
      if (signal?.aborted) throw new Error('Search cancelled');
      const shared = cached();
      if (shared !== undefined) return shared;
      const headers = publicMapHeaders(native);
      sent = true;
      const {response, body} = await request(
        url,
        json === undefined
          ? {headers, signal}
          : {
              method: 'POST',
              headers: {...headers, 'Content-Type': 'application/json'},
              body: json,
              signal,
            },
        20000,
      );
      if (response.status === 429) throw new Error(providerBusy);
      if (!response.ok || !body || typeof body !== 'object')
        throw new Error('Public routing service unavailable');
      if (host === 'https://photon.komoot.io' && !Array.isArray(body.features))
        throw new Error(searchUnavailable);
      if (cache.size >= 100) cache.delete(cache.keys().next().value!);
      cache.set(id, {until: Date.now() + 300000, body});
      return body;
    } finally {
      if (sent) setTimeout(advance, cooldownMs);
      else advance();
    }
  };
}

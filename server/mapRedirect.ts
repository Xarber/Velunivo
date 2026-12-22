// SPDX-License-Identifier: AGPL-3.0-only
import {mapLink} from './shared/mapLinks';

type Transport = (url:string, init:RequestInit)=>Promise<Response>;

/** Only contact the two providers' shorteners. Never load a final page, send
 * cookies, return HTML or follow arbitrary Location headers. */
export async function expandMapLink(input: string, transport: Transport = fetch) {
  let link = mapLink(input);
  if (!link?.short) return;
  const provider = link.provider;
  const visited = new Set<string>();
  const signal = AbortSignal.timeout(6000);
  for (let hop = 0; hop < 4; hop++) {
    const target = link.url.href;
    if (visited.has(target)) return;
    visited.add(target);
    const response = await transport(target, {
      method: 'GET', redirect: 'manual', signal, credentials: 'omit',
      headers: {Accept:'text/html', 'Accept-Language':'en'},
    });
    const location = response.headers.get('location');
    await response.body?.cancel().catch(()=>{});
    if (response.status < 300 || response.status >= 400 || !location) return;
    link = mapLink(new URL(location, target).href);
    if (!link || link.provider !== provider) return;
    if (!link.short) return link.url.href;
  }
}

// Bound admission to this anonymous, short-lived resolver. Request bodies
// contain private destinations and must never be logged or persisted.
export function mapLinkResolver(transport: Transport = fetch) {
  let active=0, windowStart=0, count=0;
  return async (url:unknown) => {
    if (typeof url !== 'string' || !mapLink(url)?.short) return {status:400};
    if (Date.now()-windowStart >= 60_000) { count=0; windowStart=Date.now(); }
    if (active >= 8 || count >= 120) return {status:429};
    count++; active++;
    try {
      const expanded = await expandMapLink(url,transport);
      return expanded ? {status:200, expanded} : {status:422};
    } catch { return {status:502}; }
    finally { active--; }
  };
}

// SPDX-License-Identifier: AGPL-3.0-only
// This allowlist is shared by the client parser and the redirect-only broker.
// Never send a complete URL supplied by a caller to an arbitrary host.
export const MAP_LINK_LIMIT = 8192;
const googleDomains = new Set(
  'com it fr de es pt ch at be nl ca com.au co.uk co.nz ie se dk fi no pl cz ro gr co.jp co.in com.br com.mx co.za com.tr co.kr com.tw com.hk com.sg co.il com.ar hu hr sk ua dk ru lt lv si cl co.id co.th com.sa co.ve ae com.co com.ph'.split(' ')
);

export function mapLink(input: string) {
  if (!input || input.length > MAP_LINK_LIMIT || /[\u0000-\u0020\\]/.test(input)) return;
  let url: URL;
  try { url = new URL(input); } catch { return; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
  const {hostname, pathname} = url;
  if (hostname === 'maps.apple.com' || hostname === 'maps.apple') {
    const short = /^\/[a-z]\/[a-zA-Z0-9._~-]+\/?$/.test(pathname);
    if (hostname === 'maps.apple' && !short) return;
    return {provider: 'apple', url, short} as const;
  }
  if (hostname === 'maps.app.goo.gl' || hostname === 'goo.gl') {
    if (!(hostname === 'goo.gl' ? /^\/maps\/[\w-]+\/?$/ : /^\/[\w-]+\/?$/).test(pathname)) return;
    return {provider: 'google', url, short: true} as const;
  }
  const google = /^(?:(www|maps)\.)?google\.(.+)$/.exec(hostname);
  if (!google || !googleDomains.has(google[2])) return;
  if (!/^\/maps(?:\/|$)/.test(pathname) && !(google[1] === 'maps' && pathname === '/')) return;
  return {provider: 'google', url, short: false} as const;
}

// A share can include a preview pin, a short link and the complete itinerary.
// Prefer the itinerary with the most stops, regardless of provider order.
export function preferredMapLink(candidates: readonly string[]) {
  let winner: string | undefined, best = -1;
  for (const candidate of candidates) {
    const link = mapLink(candidate);
    if (!link) continue;
    const {pathname, searchParams: q} = link.url;
    const destinations = [...q.getAll('destination'), ...q.getAll('daddr')];
    const path = pathname.split('/maps/dir/')[1]?.split('/').filter(Boolean) ?? [];
    const direction = destinations.length > 0 || path.length > 0;
    const points = destinations.reduce((n, d) => n + d.split(/\s+to:/i).length, 0)
      + q.getAll('waypoint').length + q.getAll('waypoints').reduce((n, s) => n + s.split('|').length, 0);
    const rank = direction ? 10 + Math.max(points, path.filter(s => !s.startsWith('@') && !s.startsWith('data=')).length)
      : link.short ? 3 : q.has('coordinate') || q.has('ll') ? 2 : 1;
    if (rank > best) { best = rank; winner = candidate; }
  }
  return winner;
}

export function extractMapLink(text: string) {
  if (typeof text !== 'string' || text.length > MAP_LINK_LIMIT * 2) return;
  const matches = text.match(/https:\/\/[^\s<>"\u0000-\u001f]+/gi) || [];
  return preferredMapLink(matches.map(raw =>
    raw.replace(/[.,;!]+$/, '').replace(/\)$/, raw.includes('(') ? ')' : '')
  ));
}

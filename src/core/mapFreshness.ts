// SPDX-License-Identifier: AGPL-3.0-only
/** Preserve the last marker, but never present a stale GPS position as live. */
const fading = 20_000, stale = 60_000;
function age(locationAt: number | undefined, presenceAt: number | undefined, now: number) {
  return Math.max(locationAt === undefined ? 0 : now-locationAt, presenceAt === undefined ? 0 : now-presenceAt);
}
export function markerOpacity(locationAt:number|undefined,presenceAt:number|undefined,now=Date.now()) {
  const ms = age(locationAt,presenceAt,now);
  return !Number.isFinite(ms) || ms > stale ? .45 : ms > fading ? .7 : 1;
}

/** No polling for static previews or already stale markers. */
export function nextMarkerFade(locationAt:number|undefined,presenceAt:number|undefined,now=Date.now()) {
  if (locationAt === undefined && presenceAt === undefined) return null;
  const ms = age(locationAt,presenceAt,now);
  if (!Number.isFinite(ms) || ms > stale) return null;
  return Math.min(2_147_483_647, Math.ceil((ms > fading ? stale : fading) + 1 - ms));
}

import { Coord, Fix, Route } from './types';
export const normalizeHeading = (degrees: number) => ((degrees % 360) + 360) % 360;
export function smoothHeading(previous: number | null, next: number, fraction = .3) {
  if (previous === null) return normalizeHeading(next);
  const delta = normalizeHeading(next - previous + 180) - 180;
  return normalizeHeading(previous + delta * fraction);
}
export function bearing(from: Coord, to: Coord) {
  if (from[0] === to[0] && from[1] === to[1]) return null;
  const rad = Math.PI / 180, a = from[1] * rad, b = to[1] * rad, d = (to[0] - from[0]) * rad;
  return normalizeHeading(Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) / rad);
}
export function freshFix(fix: Fix | null, now = Date.now()) {
  return !!fix && fix.accuracy >= 0 && fix.accuracy <= 35 && now - fix.timestamp < 15000 && now >= fix.timestamp - 1000;
}
export function roadSpeedLimit(route: Route | null, index: number | undefined) {
  if (!route || index === undefined) return null;
  const d = route.details.max_speed?.find(([a, b]) => index >= a && index < b), n = d ? Number(d[2]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 200 ? n : null;
}
export const displaySpeed = (kmh: number, unit: 'km' | 'mi') => unit === 'mi' ? kmh / 1.609344 : kmh;
export function maneuverDistance(meters: number, unit: 'km' | 'mi') { const d = Math.max(0, meters); if (unit === 'mi') { const miles = d / 1609.344; return miles >= .1 ? `${Number(miles.toFixed(1))} mi` : `${Math.round(d * 3.28084 / 10) * 10} ft`; } return Math.round(d / 10) * 10 >= 1000 ? `${Number((d / 1000).toFixed(1))} km` : `${Math.round(d / 10) * 10} m`; }
/** Round once, before applying platform-specific locale formatting in analytics. */
export function rideDistanceValue(meters: number, unit: 'km' | 'mi') {
  return Number((meters / 1000 / (unit === 'mi' ? 1.609344 : 1)).toFixed(1));
}
export function distanceLeft(meters: number, unit: 'km' | 'mi') {
  return `${rideDistanceValue(meters, unit).toFixed(1)} ${unit}`;
}
export function arrivalTime(seconds: number, now = Date.now()) {
  const arrival = new Date(now + seconds * 1000), today = new Date(now);
  const time = arrival.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return arrival.toDateString() === today.toDateString() ? time : `${arrival.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}
export function forwardHeading(route: Route | null, index: number | undefined, fix: Fix | null) {
  if (fix?.heading !== undefined && Number.isFinite(fix.heading) && fix.heading >= 0 && fix.heading < 360 && (fix.speed ?? 0) >= 1) return { heading: fix.heading, source: 'GPS direction' };
  // A route tangent keeps web navigation forward-facing when course is unavailable or stationary.
  if (route && index !== undefined) {
    for (let i = index; i < route.coordinates.length - 1; i++) { const h = bearing(route.coordinates[i], route.coordinates[i + 1]); if (h !== null) return { heading: h, source: 'Route direction' }; }
  }
  return { heading: 0, source: 'Direction unavailable' };
}

/** Approximate locations can be displayed/shared, but never used as precise movement or arrival evidence. */
export function displayableFix(fix:Fix|null,now=Date.now()){return !!fix&&fix.coordinate.every(Number.isFinite)&&Math.abs(fix.coordinate[0])<=180&&Math.abs(fix.coordinate[1])<=85&&Number.isFinite(fix.accuracy)&&fix.accuracy>=0&&fix.accuracy<=10000&&now-fix.timestamp<30000&&now>=fix.timestamp-1000;}

/** Keep a labelled last known pin; never reuse this relaxed predicate for guidance or speed. */
export function retainedMapFix(fix:Fix|null,now=Date.now()){return !!fix&&fix.coordinate.every(Number.isFinite)&&Math.abs(fix.coordinate[0])<=180&&Math.abs(fix.coordinate[1])<=85&&Number.isFinite(fix.accuracy)&&fix.accuracy>=0&&fix.accuracy<=10000&&now>=fix.timestamp-1000;}

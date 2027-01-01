import { Coord, Route } from '../core/types';
import {validCoordinate} from './routeTrack';
export {validCoordinate} from './routeTrack';
export {SHARE_ORIGIN} from './hostConfig';
export {routeLink,readRouteLink} from './routeLinks';
export const PIN_PATTERN = /^[A-Za-z0-9_-]{20}$/;
export interface SharedRoute { coordinates: Coord[]; startLabel: string; endLabel: string; }
export interface SharedProgress { position: Coord | null; arrivalAt: number; secondsLeft: number; metersLeft: number; updatedAt: number; }
export type TripMessage = { type: 'route'; route: SharedRoute } | { type: 'progress'; progress: SharedProgress } | { type: 'ended' };
export function pinFromBytes(bytes: Uint8Array) {
  if (bytes.length < 20) throw new Error('Twenty random bytes required');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  return Array.from(bytes.slice(0,20), b => alphabet[b & 63]).join('');
}
export function sharedRoute(route: Route): SharedRoute {
  return { coordinates: route.coordinates.map(p => [p[0],p[1]]), startLabel: (route.startLabel || 'Ride start').slice(0,200), endLabel: (route.endLabel || 'Destination').slice(0,200) };
}
export function sharedProgress(position: Coord | null, seconds: number, meters: number, now: number): SharedProgress {
  return { position: position ? [position[0],position[1]] : null, arrivalAt: now + Math.max(0,seconds)*1000, secondsLeft: Math.max(0,seconds), metersLeft: Math.max(0,meters), updatedAt: now };
}
// Reconstruct allowed fields; never pass arbitrary remote objects into the app or map.
export function parseTripMessage(raw: unknown): TripMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as any;
  if (v.type === 'ended') return {type:'ended'};
  if (v.type === 'route' && v.route && Array.isArray(v.route.coordinates) && v.route.coordinates.length >= 2 && v.route.coordinates.length <= 20000 && v.route.coordinates.every(validCoordinate) && typeof v.route.startLabel === 'string' && typeof v.route.endLabel === 'string') return {type:'route',route:{coordinates:v.route.coordinates.map((p:Coord)=>[p[0],p[1]]),startLabel:v.route.startLabel.slice(0,200),endLabel:v.route.endLabel.slice(0,200)}};
  const p=v.progress;
  if (v.type === 'progress' && p && (p.position === null || validCoordinate(p.position)) && ['arrivalAt','secondsLeft','metersLeft','updatedAt'].every(k=>Number.isFinite(p[k]) && p[k]>=0) && p.secondsLeft <= 86400*7 && p.metersLeft <= 10_000_000) return {type:'progress',progress:sharedProgress(p.position,p.secondsLeft,p.metersLeft,p.updatedAt)};
  return null;
}
export function previewRoute(r:SharedRoute): Route { return {id:'shared-preview',name:`${r.startLabel} → ${r.endLabel}`,coordinates:r.coordinates,kind:'track',source:'gpx',steps:[],details:{},warnings:[],startLabel:r.startLabel,endLabel:r.endLabel}; }

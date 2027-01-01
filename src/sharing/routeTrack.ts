// SPDX-License-Identifier: AGPL-3.0-only
import type {Coord, Route, Step} from '../core/types';
import type {RouteStop} from '../core/itinerary';

export const validCoordinate = (p: unknown): p is Coord =>
  Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85;

type Track = Pick<Route,'coordinates'|'steps'|'waypoints'|'returnStartIndex'|'startLabel'|'endLabel'|'safetyWarnings'>;
function validStep(step:Step, length:number) {
  return step && typeof step.text==='string' && Number.isInteger(step.index) && step.index>=0 &&
    step.index<length && Number.isFinite(step.distance) && step.distance>=0 && step.distance<=50_000_000 &&
    Number.isFinite(step.sign);
}
function label(text:string|undefined, fallback:string) {
  return typeof text==='string' && text.trim() ? text.slice(0,200) : fallback;
}

export function validStops(value:unknown):value is RouteStop[] {
  return Array.isArray(value) && value.length<=12 &&
    value.every(s=>s && validCoordinate(s.coordinate) && typeof s.label==='string' && s.label.length<=200);
}

/** Shared links and live groups use the same path. Never reduce precision,
 * project points, or copy a rider's private route metadata into a track. */
export function trackPath(raw:unknown):Track|null {
  if (!raw || typeof raw!=='object') return null;
  const {coordinates,steps,waypoints,returnStartIndex,startLabel,endLabel,safetyWarnings} = raw as Track;
  if (!Array.isArray(coordinates) || coordinates.length<2 || coordinates.length>20_000 ||
    !coordinates.every(validCoordinate) || !Array.isArray(steps) || steps.length>2_000 ||
    !steps.every(step=>validStep(step,coordinates.length))) return null;
  if (waypoints!==undefined && !validStops(waypoints)) return null;
  if (returnStartIndex!==undefined && (!Number.isInteger(returnStartIndex) ||
    returnStartIndex<0 || returnStartIndex>=coordinates.length)) return null;
  if (safetyWarnings!==undefined && (!Array.isArray(safetyWarnings) || safetyWarnings.length>100 ||
    !safetyWarnings.every(text=>typeof text==='string' && text.length<=1000))) return null;
  return {
    coordinates:coordinates.map(([x,y])=>[x,y]),
    startLabel:label(startLabel,'Ride start'),
    endLabel:label(endLabel,'Destination'),
    steps:steps.map(({text,sign,index,distance})=>({text:text.slice(0,300),sign,index,distance})),
    ...(waypoints?.length ? {waypoints:waypoints.map(({coordinate:[x,y],label})=>({coordinate:[x,y] as Coord,label}))} : {}),
    ...(returnStartIndex!==undefined ? {returnStartIndex} : {}),
    ...(safetyWarnings?.length ? {safetyWarnings:[...safetyWarnings]} : {}),
  };
}

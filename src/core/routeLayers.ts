import { Coord, Route } from './types';
import { firstAtOrAfter, routeLengths, pointAt } from './geo';
export const ROUTE_WIDTH = 8;
const standardStroke={line:ROUTE_WIDTH,outline:ROUTE_WIDTH+3};
// Tilted imagery makes the near end of a ground overlay especially prominent.
// Scale the casing with the route, including the return leg and recorded traces.
const flyoverStroke={line:3.5,outline:5};
const terrainStroke={line:5,outline:7};
export function routeStroke(satellite:boolean,tilted:boolean,renderer:'mapkit'|'maplibre'){
  if(!satellite||!tilted)return standardStroke;
  return renderer==='mapkit'?flyoverStroke:terrainStroke;
}
export const ROUTE_GREEN = '#28DAB0';
export const ROUTE_GRAY = '#A7AFBA';
export type MapTrace = Coord[][] | {replay:Coord[][]};
export function routeLayers(routes: Route[], selected: Route | null, completedMeters?: number, trace?: MapTrace,accent=ROUTE_GREEN) {
  // A replay's flattened coordinates are only used to fit the map.
  // Never draw a straight chord across a missing GPS interval.
  if(trace && !Array.isArray(trace)){
    return trace.replay.filter(line=>line.length>1).map((coordinates,i)=>
      ({id:`replay-segment-${i}`,coordinates,color:accent,outline:'#075C50'}));
  }
  const trail=(trace || []).filter(segment=>segment.length>1).map((coordinates,i)=>({id:`travelled-trace-${i}`,coordinates,color:ROUTE_GRAY,outline:'#56616E'}));
  const alternatives = [...trail, ...routes.filter(r => r.id !== selected?.id).map(r => ({ id: `${r.id}-alternative`, coordinates: r.coordinates, color: ROUTE_GRAY, outline: '#56616E' }))];
  if (!selected) return alternatives;
  const points = selected.coordinates;
  const split = selected.returnStartIndex;
  const hasReturn = split !== undefined && Number.isInteger(split) && split > 0 && split < points.length - 1;
  const lengths = hasReturn || (completedMeters ?? 0) > 0 ? routeLengths(points) : [];
  const outbound = hasReturn
    && (completedMeters === undefined || completedMeters < lengths[split]);
  const returning = outbound ? points.slice(split) : [];
  const end = outbound ? split + 1 : points.length;
  let ahead: Coord[], behind: Coord[] = [];
  if (completedMeters !== undefined && completedMeters > 0) {
    const total = lengths.at(-1)!;
    const meters = Math.min(total, completedMeters);
    const cut = pointAt(points, meters, lengths);
    const i = Math.max(1, firstAtOrAfter(lengths, meters));
    behind = points.slice(0, i);
    behind.push(cut);
    ahead = meters >= total ? [] : [cut, ...points.slice(i, end)];
  } else {
    ahead = outbound ? points.slice(0, end) : points;
  }
  return [...alternatives,...(returning.length>1?[{id:`${selected.id}-return`,coordinates:returning,color:ROUTE_GRAY,outline:'#56616E'}]:[]), ...(behind.length > 1 ? [{ id: `${selected.id}-completed`, coordinates: behind, color: ROUTE_GRAY, outline: '#56616E' }] : []), ...(ahead.length > 1 ? [{ id: `${selected.id}-selected`, coordinates: ahead, color: accent, outline: '#24383B' }] : [])];
}

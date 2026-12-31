// SPDX-License-Identifier: AGPL-3.0-only
import type {Coord, Profile} from './types';
import type {RoutePreferences} from './routePreferences';
import {valhallaRequest} from './valhalla';

export const maxStops = 12;
export type TravelMode = 'bike' | 'car';

function validateCount(count:number) {
  if (!Number.isInteger(count) || count < 2 || count > maxStops) throw new Error('Unsupported stop count');
}

// Origins exclude the fixed destination. Targets exclude the fixed start.
// Keep repeated coordinates distinct, including round trips.
export function stopMatrixRequest(start:Coord, end:Coord, stops:Coord[], kind:TravelMode,
  profile:Pick<Profile,'maxSpeed'|'ridingLimit'>, preferences:RoutePreferences) {
  validateCount(stops.length);
  const points = [start,...stops,end].map(([lon,lat]) => {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon)>180 || Math.abs(lat)>85)
      throw new Error('Invalid stop coordinate');
    return {lon,lat};
  });
  const {costing,costing_options,units} = valhallaRequest(start,end,kind,profile,'en',preferences);
  return {sources:points.slice(0,-1),targets:points.slice(1),costing,costing_options,units};
}

function travelTimes(response:unknown, size:number):number[][] {
  const rows = (response as {sources_to_targets?:unknown}|null)?.sources_to_targets;
  if (!Array.isArray(rows) || rows.length!==size) throw new Error('Incomplete time matrix');
  return Array.from(rows,(row,from) => {
    if (!Array.isArray(row) || row.length!==size) throw new Error('Incomplete time matrix');
    return Array.from(row,(cell,to) => {
      if (!cell || (cell.from_index!==undefined && cell.from_index!==from) ||
          (cell.to_index!==undefined && cell.to_index!==to)) throw new Error('Misaligned time matrix');
      if (cell.time===null) return Infinity; // No street connection in this direction.
      if (!Number.isFinite(cell.time) || cell.time < 0) throw new Error('Invalid travel time');
      return cell.time;
    });
  });
}

/** Exact directed shortest path visiting each intermediate stop once (Held–Karp).
 * Each state uses 9 bytes, at most 432 KiB for the planner's twelve stops.
 * No permutations, network calls or route geometries inside the search. */
export function fastestStopOrder(response:unknown, count:number) {
  validateCount(count);
  const times = travelTimes(response,count+1);
  const all = (1<<count)-1;
  const best = new Float64Array((all+1)*count).fill(Infinity);
  const previous = new Int8Array(best.length).fill(-1);
  for (let j=0;j<count;j++) best[(1<<j)*count+j]=times[0][j];
  let seconds=Infinity, last=-1;
  for (let mask=1;mask<=all;mask++) {
    for (let i=0;i<count;i++) {
      const elapsed=best[mask*count+i];
      if (!Number.isFinite(elapsed)) continue;
      if (mask===all) {
        const total=elapsed+times[i+1][count];
        if (total<seconds) {seconds=total; last=i;}
        continue;
      }
      for (let j=0;j<count;j++) {
        const bit=1<<j;
        if (mask&bit) continue;
        const next=(mask|bit)*count+j, value=elapsed+times[i+1][j];
        if (value<best[next]) {
          best[next]=value;
          previous[next]=i;
        }
      }
    }
  }
  if (last<0) throw new Error('No complete stop order');
  const original=times.reduce((sum,row,i)=>sum+row[i],0);
  // Preserve the user's order on ties, including subsecond rounding.
  if (original-seconds<1) return null;
  const order:number[]=[];
  for (let mask=all;mask;) {
    order.push(last);
    const parent=previous[mask*count+last];
    mask^=1<<last;
    last=parent;
  }
  return order.reverse();
}

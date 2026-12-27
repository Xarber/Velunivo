// SPDX-License-Identifier: AGPL-3.0-only
import type {Coord} from './types';

export type ViewportHint = {ready:boolean; coordinate?:Coord};
export function validCenter(p:unknown):p is Coord {
  return Array.isArray(p) && p.length===2 && p.every(Number.isFinite)
    && Math.abs(p[0])<=180 && Math.abs(p[1])<=85;
}

/** A local first-frame hint. It cannot provide a location fix or enter a ride. */
export function viewportHint(read:()=>Promise<string|null>, write:(json:string)=>Promise<void>) {
  let state:ViewportHint = {ready:false};
  let pending:Promise<void> | undefined;
  let lastSaved = -Infinity;
  const listeners = new Set<()=>void>();
  function publish(value:ViewportHint) {
    state=value;
    listeners.forEach(fn=>fn());
  }
  async function restore() {
    let coordinate:unknown;
    try {coordinate=JSON.parse((await read()) ?? 'null');} catch { /* Invalid hints never block the map. */ }
    if (!state.ready) publish(validCenter(coordinate) ? {ready:true,coordinate} : {ready:true});
  }
  return {
    snapshot:()=>state,
    subscribe(fn:()=>void) {
      listeners.add(fn);
      if (!state.ready) pending ??= restore();
      return ()=>{listeners.delete(fn);};
    },
    remember(coordinate:Coord|undefined, now=Date.now()) {
      if (!validCenter(coordinate) || now-lastSaved<15000) return;
      if (coordinate[0]===state.coordinate?.[0] && coordinate[1]===state.coordinate?.[1]) return;
      lastSaved=now;
      publish({ready:true,coordinate:[...coordinate]});
      void write(JSON.stringify(coordinate)).catch(()=>{ /* The in-memory hint still works. */ });
    },
  };
}

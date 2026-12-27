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
  const writes=new Set<Promise<unknown>>();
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
    async clear(remove:()=>Promise<unknown>){
      // A late launch read or older pending write must never resurrect the
      // previous position after a confirmed in-app reset.
      lastSaved=Infinity;
      publish({ready:true});
      try{
        await Promise.all(writes);
        await remove();
      }finally{lastSaved=-Infinity;}
    },
    remember(coordinate:Coord|undefined, now=Date.now()) {
      if (!validCenter(coordinate) || now-lastSaved<15000) return;
      if (coordinate[0]===state.coordinate?.[0] && coordinate[1]===state.coordinate?.[1]) return;
      lastSaved=now;
      publish({ready:true,coordinate:[...coordinate]});
      const saving=write(JSON.stringify(coordinate)).catch(()=>{ /* The in-memory hint still works. */ });
      writes.add(saving);
      void saving.then(()=>writes.delete(saving));
    },
  };
}

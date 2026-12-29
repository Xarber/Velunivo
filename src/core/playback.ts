// SPDX-License-Identifier: AGPL-3.0-only
export type Transport = {elapsed:number; playing:boolean; rate:1|2|4};
export const initialTransport:Transport={elapsed:0,playing:false,rate:1};

export type PlaybackEvent =
  | {type:'toggle'|'pause'|'rate'}
  | {type:'seek'|'jump'|'tick';ms:number};

export function replayTime(milliseconds:number) {
  const total=Number.isFinite(milliseconds)?Math.max(0,Math.floor(milliseconds/1000)):0;
  const pad=(n:number)=>String(n).padStart(2,'0');
  const hours=Math.floor(total/3600), minutes=Math.floor(total/60)%60;
  return (hours?hours+':'+pad(minutes):minutes)+':'+pad(total%60);
}

/** Completed and interrupted rides use elapsed time, never an ETA rounded up to minutes. */
export function recordedTime(ride: {startedAt: number; endedAt?: number; lastFixAt?: number}, observedSeconds?: number) {
  const end = ride.endedAt ?? ride.lastFixAt;
  const elapsed = end === undefined ? (observedSeconds ?? 0) * 1000 : end - ride.startedAt;
  return Number.isFinite(elapsed) && elapsed > 0 ? replayTime(elapsed) : undefined;
}

/** Shared control semantics for all historical tracks. Seeking never starts a paused player. */
export function transport(state:Transport, event:PlaybackEvent, duration:number):Transport {
  const end=Number.isFinite(duration)?Math.max(0,duration):0;
  if(event.type==='rate')return {...state,rate:state.rate===1?2:state.rate===2?4:1};
  if(event.type==='pause'||end===0)return state.playing?{...state,playing:false}:state;
  if(event.type==='toggle')return state.playing?{...state,playing:false}
    :{...state,playing:true,elapsed:state.elapsed>=end?0:state.elapsed};
  if(!('ms' in event)||!Number.isFinite(event.ms))return state;
  if(event.type==='tick'&&(!state.playing||event.ms<=0))return state;
  const target=event.type==='seek'?event.ms:state.elapsed+event.ms*(event.type==='tick'?state.rate:1);
  const elapsed=Math.max(0,Math.min(end,target));
  return {...state,elapsed,playing:state.playing&&elapsed<end};
}

export function markerTime(start:number,stamp:number,duration:number){
  const at=stamp-start;
  return Number.isFinite(at)&&at>=0&&duration>0?Math.min(at,duration):null;
}

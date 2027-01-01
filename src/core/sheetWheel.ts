// SPDX-License-Identifier: AGPL-3.0-only
import {sheetSnap,type SheetBounds,type SheetStop} from './sheetGesture';

// Fractional trackpad deltas belong to one stroke. A discrete mouse notch
// should also be enough to reach the next position on a tall display.
export const wheelIdleMs=125;
export function wheelDistance(x:number,y:number,mode:number,page:number){
  if(!Number.isFinite(y)||!Number.isFinite(x)||Math.abs(y)<=Math.abs(x))return 0;
  const pixels=mode===1?y*16:mode===2?y*page:y;
  return Math.max(-page,Math.min(page,pixels));
}

export function wheelStep(from:SheetStop,distance:number):SheetStop{
  'worklet';
  if(!Number.isFinite(distance)||Math.abs(distance)<8)return from;
  if(distance<0)return from===0?1:2;
  return from===2?1:0;
}

export function wheelStop(from:SheetStop,start:number,height:number,bounds:SheetBounds):SheetStop{
  'worklet';
  const step=wheelStep(from,start-height);
  if(step===from)return from;
  if(bounds.middle===bounds.full)return step>from?2:0;
  // Keep the entire travel of a long, continuous swipe.
  const nearest=sheetSnap(height,0,from,bounds);
  return step>from?Math.max(step,nearest) as SheetStop:Math.min(step,nearest) as SheetStop;
}

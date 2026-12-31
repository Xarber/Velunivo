// SPDX-License-Identifier: AGPL-3.0-only
// Feedback stays inside the anchored panel. Resistance increases gradually
// instead of hitting a hard stop when the finger has moved 60 points.
export function sheetPull(distance:number) {
  'worklet';
  return 16*distance/(64+Math.abs(distance));
}
export function sheetDecision(dx:number,dy:number,velocityY=0) {
  'worklet';
  if(Math.abs(dy)<=10 || Math.abs(dy)<=Math.abs(dx))return null;
  if(Math.abs(dy)>25)return dy<0;
  if(Math.abs(velocityY)>250 && dy*velocityY>0)return dy<0;
  return null;
}

export type SheetStop = 0 | 1 | 2;
export type SheetBounds = {compact:number; middle:number; full:number};

// The screen, native gestures and pointer adapter all use these same detents.
export function sheetBounds(compact:number, preferred:number, full:number):SheetBounds {
  'worklet';
  const low=Math.min(full,compact);
  return {compact:low,middle:Math.min(full,Math.max(low,preferred)),full};
}
export function stopHeight(stop:SheetStop,bounds:SheetBounds) {
  'worklet';
  return stop===2 ? bounds.full : stop===1 ? bounds.middle : bounds.compact;
}
export function dragSheet(height:number,deltaY:number,{compact,full}:SheetBounds) {
  'worklet';
  // Integrate pointer deltas, so reversing at an edge moves the panel immediately.
  return Math.max(compact,Math.min(full,height-deltaY));
}
export function sheetSnap(height:number,velocityY:number,from:SheetStop,bounds:SheetBounds):SheetStop {
  'worklet';
  const {compact,middle,full}=bounds;
  if (full-compact<8) return from;
  const projected=height-Math.max(-240,Math.min(240,velocityY*.16));
  const hasMiddle=middle-compact>=44 && full-middle>=44;
  if(!hasMiddle) return projected>=(compact+full)/2?2:0;
  if(projected<(compact+middle)/2)return 0;
  if(projected>(middle+full)/2)return 2;
  // A decisive pull past the middle can skip it. A short flick from either
  // end should still reveal a useful amount of content on a tall display.
  if(from===0 && velocityY < -1250 && height>middle-30)return 2;
  if(from===2 && velocityY > 1250 && height<middle+30)return 0;
  return 1;
}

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

// The header always contains at least the grip. During the switch from
// planning to riding the new footer can fill the old compact frame before
// its size reaches React. Feeding that temporary zero back into the next
// minimum height would leave no room to measure the header again.
export function sheetHeaderHeight(previous:number,measured:number){
  return Number.isFinite(measured)&&measured>0?measured:previous;
}

// The screen, native gestures and pointer adapter all use these same detents.
export function sheetBounds(compact:number, preferred:number, full:number):SheetBounds {
  'worklet';
  const low=Math.max(0,Math.min(full,compact));
  // Don't offer a second stop on top of the footer. A tall footer (or a
  // short landscape display) can use one expanded position instead.
  const middle=Math.min(full,Math.max(low+88,preferred));
  return {compact:low,middle:full-middle<44?full:middle,full};
}
export function stopHeight(stop:SheetStop,bounds:SheetBounds) {
  'worklet';
  return stop===2 ? bounds.full : stop===1 ? bounds.middle : bounds.compact;
}

// The settled offset belongs to layout, even if an OS dialog suspended
// the animation thread. Only the displacement of an active drag or spring
// belongs to a transform. A negative live height means there is no drag.
export function sheetTravelOffset(full:number,restGap:number,live:number){
  'worklet';
  return live<0 ? 0 : Math.max(0,full-live)-restGap;
}

// The planner's extra row can slip below the mask, but no other footer
// should travel. These two offsets must always add up to the surface gap.
export function sheetBodyOffsets(gap:number,threshold:number){
  'worklet';
  const shift=Math.min(gap,threshold);
  return {shift,spill:gap-shift};
}
// On short windows there is no distinct middle height. The grip must
// still restore a useful amount of map space when pressed at the top.
export function sheetCommand(next:SheetStop,from:SheetStop,twoStops:boolean):SheetStop {
  return next===1 && twoStops ? (from===0?2:0) : next;
}
export function dragSheet(height:number,deltaY:number,{compact,full}:SheetBounds) {
  'worklet';
  // Integrate pointer deltas, so reversing at an edge moves the panel immediately.
  return Math.max(compact,Math.min(full,height-deltaY));
}

// deltaY is visible movement (up is negative). Spend each point once, even
// when a single sample crosses the boundary or reverses on the way back.
// The caller clamps the offset against the list's *new* viewport after layout.
export function scrollSheetBy(height:number,offset:number,deltaY:number,bounds:SheetBounds) {
  'worklet';
  const y=Math.max(0,offset);
  const toList=deltaY>0 ? Math.min(y,deltaY) : Math.min(0,deltaY+Math.max(0,bounds.full-height));
  return {height:dragSheet(height,deltaY-toList,bounds),offset:y-toList};
}
export function sheetSnap(height:number,velocityY:number,from:SheetStop,bounds:SheetBounds):SheetStop {
  'worklet';
  const {compact,middle,full}=bounds;
  if (full-compact<8) return from;
  const velocity=Number.isFinite(velocityY)?velocityY:0;
  const projected=height-Math.max(-300,Math.min(300,velocity*.18));
  const hasMiddle=middle-compact>=44 && full-middle>=44;
  if(!hasMiddle) return projected>=(compact+full)/2?2:0;
  // A short, intentional flick should always be able to leave a detent,
  // including on a tall display. Don't let a tiny drift skip a nearby stop.
  if(velocity < -650 && height>=stopHeight(from,bounds)+8 && from!==2){
    return from===1 || projected>(middle+full)/2 || height>middle-30 && velocity < -1250?2:1;
  }
  if(velocity > 650 && height<=stopHeight(from,bounds)-8 && from!==0){
    return from===1 || projected<(compact+middle)/2 || height<middle+30 && velocity > 1250?0:1;
  }
  if(projected<(compact+middle)/2)return 0;
  if(projected>(middle+full)/2)return 2;
  return 1;
}

/** Fade the floating material into a continuous surface only near the top.
 * The safe content frame never crosses the system controls. */
export function sheetEdgeProgress(height:number,bounds:SheetBounds) {
  'worklet';
  const base=bounds.middle<bounds.full?bounds.middle:bounds.compact;
  const distance=Math.max(1,Math.min(128,(bounds.full-base)*.75));
  const t=Math.max(0,Math.min(1,1-(bounds.full-height)/distance));
  return t*t*(3-2*t);
}

/** Ignore momentum from before a pause or from a flick against a boundary. */
export function sheetReleaseSpeed(speed:number,lastMovementMs:number) {
  'worklet';
  return !Number.isFinite(speed)||lastMovementMs>90?0:Math.min(2200,Math.max(-2200,speed));
}

export function sheetCanStart(dx:number,dy:number) {
  'worklet';
  if(Math.abs(dx)>7 && Math.abs(dx)>=Math.abs(dy))return 'scroll';
  return Math.abs(dy)>7?'drag':'wait';
}

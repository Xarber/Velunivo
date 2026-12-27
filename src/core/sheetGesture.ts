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

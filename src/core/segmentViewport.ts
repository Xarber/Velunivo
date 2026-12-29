// SPDX-License-Identifier: AGPL-3.0-only
export type SegmentPosition={x:number;width:number};
const inset=4;

/** The extra action must never create its own overflow. Measure against
 * the complete track, independently of the visible scrolling area. */
export function segmentOverflow(track:number,content:number){
  return track>0&&content>track+1;
}

export function revealSegment(selected:SegmentPosition|undefined,viewport:SegmentPosition){
  if(!selected||!viewport.width)return;
  const start=selected.x-inset;
  const end=selected.x+selected.width+inset-viewport.width;
  const next=Math.max(0,Math.min(start,Math.max(viewport.x,end)));
  if(Math.abs(viewport.x-next)>1)return next;
}

/** Show the first incomplete label in full. At the end, one tap returns to
 * the beginning. A page movement never changes the chosen data series. */
export function moreSegments(content:number,viewport:SegmentPosition,items:Iterable<SegmentPosition>){
  const max=content-viewport.width;
  if(max<=viewport.x+1||viewport.width<=0)return 0;
  let next=max;
  for(const item of items){
    if(item.x-inset>viewport.x+1&&item.x+item.width>viewport.x+viewport.width-inset)
      next=Math.min(next,item.x-inset);
  }
  return next;
}

// SPDX-License-Identifier: AGPL-3.0-only
type Bounds={left:number;right:number;top:number;bottom:number};
export function helpPlacement(anchor:Bounds,width:number,height:number){
  const inset=Math.min(16,width/8,height/8);
  const card=Math.min(420,width-2*inset);
  const center=(anchor.left+anchor.right)/2;
  const left=Math.max(inset,Math.min(width-inset-card,center-card/2));
  const below=height-anchor.bottom-inset,above=anchor.top-inset;
  if(Math.max(below,above)<210){
    // Wide, short phones may have too little room on either side.
    return {width:card,left,top:inset,maxHeight:height-2*inset};
  }
  if(below>=320||below>=above)return {width:card,left,top:anchor.bottom,maxHeight:below};
  return {width:card,left,bottom:height-anchor.top,maxHeight:above};
}

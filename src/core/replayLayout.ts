// SPDX-License-Identifier: AGPL-3.0-only
type Insets={top:number;bottom:number;left:number;right:number};

/** Use the map's measured viewport. Tab navigators can consume part of the window. */
export function replayPanel(width:number,height:number,insets:Insets) {
  const space=width-insets.left-insets.right;
  const landscape=width>height,side=landscape||width>=800;
  const margin=space<380?12:20;
  const available=height-insets.top-insets.bottom;
  const column=landscape?Math.min(340,Math.round(space*.44)):390;
  const panelWidth=side?Math.min(column,space-margin*2):space-margin*2;
  const maxHeight=Math.max(0,available-(side?84:Math.min(284,Math.max(172,available*.46))));
  return {side,landscape,margin,panelWidth,maxHeight,expandedHeight:Math.min(maxHeight,540),
    inlineTools:landscape||(!side&&available<580)};
}

/** Keep the camera target in the area left uncovered by the measured controls. */
export function replayMapPadding(width:number,height:number,insets:Insets,panelHeight:number){
  const {side,panelWidth,margin}=replayPanel(width,height,insets);
  if(side)return {top:insets.top+65,bottom:insets.bottom+24,left:insets.left+panelWidth+margin+20,right:insets.right+100};
  const top=insets.top+70;
  return {top,bottom:Math.min(insets.bottom+panelHeight+32,Math.max(0,height-top-100)),left:24+insets.left,right:52+insets.right};
}

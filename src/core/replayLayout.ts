// SPDX-License-Identifier: AGPL-3.0-only
type Insets={top:number;bottom:number;left:number;right:number};

// Some recordings begin before the first timestamped fix. Fit the saved
// geometry in the free viewport until there is a position to follow. A
// manual pan must still win, even if a fix appears immediately afterwards.
export function replayCamera(follow:boolean,overview:boolean,hasFix:boolean){
  return {follow:follow&&!overview&&hasFix,overview:overview||(follow&&!hasFix)};
}

/** Use the map's measured viewport. Tab navigators can consume part of the window. */
export function replayPanel(width:number,height:number,insets:Insets) {
  const space=width-insets.left-insets.right;
  const landscape=width>height,side=landscape||width>=800;
  const margin=space<380?12:20;
  const available=height-insets.top-insets.bottom;
  const column=landscape?Math.min(340,Math.round(space*.44)):390;
  const panelWidth=side?Math.min(column,space-margin*2):space-margin*2;
  // Back takes 44 pt. On a short wide phone, share its row with the
  // 4 map actions and reserve room on the right for the speed readout.
  const headerTools=landscape&&space>=556&&available<430;
  const headerWidth=headerTools?Math.max(0,space-158):panelWidth;
  const mapRoom=available<580?Math.min(228,Math.max(172,available*.44)):Math.min(284,available*.46);
  const maxHeight=Math.max(0,available-(side?84:mapRoom));
  // The regular transport has three touch rows, separate timestamps and
  // outer padding. When it cannot fit, share the clock row with the rate
  // and disclosure controls. The slider keeps the entire panel width.
  const compactTimeline=landscape&&maxHeight<206;
  return {side,landscape,margin,panelWidth,maxHeight,expandedHeight:Math.min(maxHeight,540),
    compactTimeline,headerTools,headerWidth,inlineTools:landscape||(!side&&available<580)};
}

/** On short displays give one playing clip the space beside the transport.
 * Keep enough room for both seek buttons and fall back to the full-width
 * scroll layout for larger text or a group of simultaneous clips. */
export function replayClipWidth(panel:ReturnType<typeof replayPanel>,videos:number,fontScale:number) {
  if(videos!==1||!panel.landscape||panel.maxHeight>360||panel.panelWidth<306||fontScale>1.3)return 0;
  return Math.min(98,panel.panelWidth-228);
}

/** Keep the camera target in the area left uncovered by the measured controls. */
export function replayMapPadding(width:number,height:number,insets:Insets,panelHeight:number){
  const {side,panelWidth,margin}=replayPanel(width,height,insets);
  if(side)return {top:insets.top+65,bottom:insets.bottom+24,left:insets.left+panelWidth+margin+20,right:insets.right+100};
  const top=insets.top+70;
  return {top,bottom:Math.min(insets.bottom+panelHeight+32,Math.max(0,height-top-100)),left:24+insets.left,right:52+insets.right};
}

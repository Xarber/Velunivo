// SPDX-License-Identifier: AGPL-3.0-only
import type {SheetStop} from './sheetGesture';

type Insets={top:number;bottom:number;left:number;right:number};

// A short landscape viewport merges the two open heights. Remember that
// position as the middle stop so rotation back to portrait reveals the map.
export function replayStop(stop:SheetStop,twoStops:boolean):SheetStop{
  return twoStops&&stop===2?1:stop;
}

// Some recordings begin before the first timestamped fix. Fit the saved
// geometry in the free viewport until there is a position to follow. A
// manual pan must still win, even if a fix appears immediately afterwards.
export function replayCamera(follow:boolean,overview:boolean,hasFix:boolean){
  return {follow:follow&&!overview&&hasFix,overview:overview||(follow&&!hasFix)};
}

/** Use the map's measured viewport. Tab navigators can consume part of the window. */
export function replayPanel(width:number,height:number,insets:Insets) {
  const space=width-insets.left-insets.right;
  const landscape=width>height,side=landscape||width>=700;
  const available=height-insets.top-insets.bottom;
  const margin=space<380||landscape&&available<520?12:20;
  const column=landscape?Math.min(340,Math.max(256,Math.round(space*.44)),space*.58):390;
  const panelWidth=Math.max(0,side?Math.min(column,space-margin*2):space-margin*2);
  // Back takes 44 pt. On a short wide phone, share its row with the
  // 4 map actions and reserve room on the right for the speed readout.
  const headerTools=landscape&&space>=556&&available<430;
  const headerWidth=headerTools?Math.max(0,space-158):panelWidth;
  // Memories use the two separate map buttons at the top right. Allow
  // 96 pt for their glass, 12 pt at both edges and 10 pt between groups.
  const memoryHeaderWidth=Math.min(panelWidth,Math.max(44,space-130));
  // The middle stop leaves the map tools clear. At full height Back stays
  // in the top row even when the phone sheet fills its surrounding edges.
  const top=insets.top+72,bottom=12;
  const maxHeight=Math.max(0,height-insets.bottom-top-bottom);
  const mapRoom=available<580?Math.max(172,available*.42):Math.max(280,available*.43);
  const expandedHeight=Math.max(0,Math.min(maxHeight,side?540:Math.min(480,available-mapRoom)));
  // Keep the timeline pinned, with room for at least one row underneath.
  const compactTimeline=maxHeight<206;
  const inlineTime=maxHeight<300;
  return {side,landscape,margin,panelWidth,top,bottom,maxHeight,expandedHeight,
    compactTimeline,inlineTime,headerTools,headerWidth,memoryHeaderWidth,inlineTools:landscape||(!side&&available<580)};
}

/** On short displays give one playing clip the space beside the transport.
 * Keep enough room for both seek buttons and fall back to the full-width
 * scroll layout for larger text or a group of simultaneous clips. */
export function replayClipWidth(panel:ReturnType<typeof replayPanel>,videos:number,fontScale:number) {
  if(videos!==1||!panel.landscape||panel.compactTimeline||panel.maxHeight>360||panel.panelWidth<306||fontScale>1.3)return 0;
  return Math.min(98,panel.panelWidth-228);
}

// A single clip can stay with the controls between portrait and landscape.
// Larger groups or a short viewport must be able to scroll past the videos.
export function replayMediaPlacement(panel:ReturnType<typeof replayPanel>,videos:number,fontScale:number) {
  const width=replayClipWidth(panel,videos,fontScale);
  return {width,scroll:videos>1||videos===1&&!width&&panel.maxHeight<440};
}

/** Keep the camera target in the area left uncovered by the measured controls. */
export function replayMapPadding(width:number,height:number,insets:Insets,panelHeight:number){
  const {side,panelWidth,margin}=replayPanel(width,height,insets);
  if(side)return {top:insets.top+65,bottom:insets.bottom+24,left:insets.left+panelWidth+margin+20,right:insets.right+100};
  const top=insets.top+70;
  return {top,bottom:Math.min(insets.bottom+panelHeight+32,Math.max(0,height-top-100)),left:24+insets.left,right:52+insets.right};
}

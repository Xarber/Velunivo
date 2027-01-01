import {Coord} from './types';
import {distance} from './geo';
export type AreaBounds=[number,number,number,number];
export interface SelectionRect {x:number;y:number;width:number;height:number;}
export interface MapAreaSelection {rect:SelectionRect;onChange(bounds:AreaBounds):void;}
type MapPadding={top:number;left:number;right:number;bottom:number};

// Keep the Back target outside the name scroll view. A keyboard can leave
// space for only one field. Use the leading edge for Back in that case.
export function mapEditorHeader(height:number,width:number,fontScale:number){
  const scale=Math.max(1,fontScale);
  // Two insets, button row, gap, then the field and its label.
  return height>=32+44+10+78*scale && width>=54+174*scale ? 'above' : 'beside';
}

// Saved Places has its own header outside the map. Reserving route panels
// here could leave no height at all for the coordinates on short phones.
const placeMargin:MapPadding={top:24,bottom:24,left:24,right:24};
export function pickerPadding(view:{width:number;height:number},rect?:SelectionRect,padding?:MapPadding){
  if(!(view.width>0 && view.height>0))return;
  if(rect)return padding && cropMatchesMap(view,rect,padding) ? padding : undefined;
  return padding??placeMargin;
}

// Projected corners are reported after pans, automatic camera fits and
// layout changes. Only a user gesture may replace the area to restore.
export function createAreaAnchor(){
  let dragged=false;
  let pending=false;
  let chosen:AreaBounds|undefined;
  return {
    move(){dragged=true;pending=true;},
    sample(bounds:AreaBounds){
      if(!pending)return;
      chosen=bounds;
      pending=false;
    },
    canFollow(){return !dragged;},
    restore(){return chosen;},
  };
}

// The map can extend behind a cutout. Keep the form and the square inside
// the safe area, then express the camera padding in full map coordinates.
export function downloadAreaLayout(mapFrameWidth:number,height:number,safeTop:number,safeBottom:number,safeLeft=0,safeRight=0){
  const width=Math.max(0,mapFrameWidth-safeLeft-safeRight);
  const horizontal=width>=460&&width>height;
  const inset=width<620?10:16;
  const top=safeTop+inset;
  const available=Math.max(0,height-top-safeBottom-inset);
  const formWidth=Math.max(0,Math.min(horizontal?Math.min(390,Math.max(244,width*.44)):540,width-inset*2));
  const formHeight=horizontal ? available :
    Math.min(390,Math.max(0,Math.min(available*.52,available-122)));
  const form={
    left:horizontal?inset:(width-formWidth)/2,top:top+available-formHeight,width:formWidth,height:formHeight,
  };
  const mapLeft=horizontal?form.left+form.width+inset:inset;
  const mapTop=top+56;
  const mapWidth=Math.max(0,width-inset-mapLeft);
  const mapHeight=Math.max(0,(horizontal?height-safeBottom-inset:form.top-inset)-mapTop);
  const side=Math.max(0,Math.floor(Math.min(480,mapWidth,mapHeight)));
  const rect={x:safeLeft+Math.round(mapLeft+(mapWidth-side)/2),y:Math.round(mapTop+(mapHeight-side)/2),width:side,height:side};
  const fitPadding={left:rect.x,top:rect.y,right:mapFrameWidth-rect.x-side,bottom:height-rect.y-side};
  return {rect,fitPadding,form:{...form,left:form.left+safeLeft},horizontal,top};
}

/** MapKit may report ready before onLayout, and rotation can deliver a new
 * crop and its native viewport one frame apart. Never fit a mismatched pair. */
export function cropMatchesMap(view:{width:number;height:number}, rect:SelectionRect,
  padding:MapPadding){
  return rect.width>0 && rect.height>0 && rect.x===padding.left && rect.y===padding.top &&
    Math.abs(view.width-rect.x-rect.width-padding.right)<1 &&
    Math.abs(view.height-rect.y-rect.height-padding.bottom)<1;
}
export function areaBounds(a:Coord,b:Coord):AreaBounds {const bounds:AreaBounds=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];if(!bounds.every(Number.isFinite)||bounds[0]<-180||bounds[2]>180||bounds[1]<-85||bounds[3]>85||bounds[0]===bounds[2]||bounds[1]===bounds[3])throw new Error('Choose a valid map area.');return bounds;}
export function validateArea(bounds:AreaBounds){if(bounds[2]-bounds[0]>.18||bounds[3]-bounds[1]>.12)throw new Error('Zoom in to select a smaller map area.');return areaBounds([bounds[0],bounds[1]],[bounds[2],bounds[3]]);}
export function areaDimensions(b:AreaBounds){const latitude=(b[1]+b[3])/2,longitude=(b[0]+b[2])/2;return {width:distance([b[0],latitude],[b[2],latitude]),height:distance([longitude,b[1]],[longitude,b[3]])};}

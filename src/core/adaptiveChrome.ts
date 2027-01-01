export function mapHeaderTop(_width:number,safeTop:number,bar?:{top:number;bottom:number}){return Math.max(safeTop,bar?.bottom??0)+8;}
export function libraryColumns(width:number){return width>=900?4:width>=700?3:1;}

// Standard tabs already place their entire bar (including the navigation
// inset) outside the map. A floating or hidden bar leaves it inside the map.
export function exploreBottomInset(safeBottom:number,overlayTabs:boolean,rideActive:boolean) {
  return overlayTabs || rideActive ? safeBottom : 0;
}

// In portrait a small browser can use the whole window. Always leave the
// map interactive alongside a landscape sheet, even on a short phone.
export function browserSidePanel(width:number,height:number) {
  return width>height || width>=700;
}

// Keep the first sentence visible before a user advances the tour. A narrow
// split window or larger text can leave too little room for a second column.
export function welcomeLayout(width:number,height:number,fontScale:number,insets:{
  top:number;bottom:number;left:number;right:number;
}){
  const usableWidth=width-insets.left-insets.right;
  const usableHeight=height-insets.top-insets.bottom;
  const compact=height<510;
  const wide=width>height && usableWidth>=420 && usableWidth/fontScale>=310;
  const stackActions=usableWidth/fontScale<285;
  return {
    compact,wide,stackActions,
    textFirst:!wide && (compact||fontScale>=1.6),
    scrollActions:usableHeight<260||fontScale>1.7||(stackActions&&compact),
  };
}

// Use the measured area above the tab bar and below any camera cutout.
// A short phone benefits more from an extra row of scrollable controls
// than from keeping the map toolbar under the sheet.
export function ridePanelLayout(width:number,height:number,overlay:number,
  safe:{left:number;right:number;top:number},kind:'navigation'|'recording'|'home',turnHeight=0){
  const landscape=width>height;
  const usable=Math.max(0,width-safe.left-safe.right);
  const floating=landscape || width>=700;
  const short=landscape && overlay-safe.top<520;
  const margin=short?12:width<380?14:20;
  const room=Math.max(0,usable-2*margin);
  const barWidth=kind==='navigation'?240:192;
  const toolsOnMap=short && usable>=barWidth+270;
  // Leave room for the five native buttons (48 pt each) and a gap to
  // either side of the toolbar, even in a short split-screen window.
  const mapMin=toolsOnMap ? barWidth+margin*2 : Math.max(192,usable*.4);
  const column=floating ? Math.max(0,Math.min(
    landscape?Math.max(298,Math.min(340,usable*.42)):390,
    usable-margin-mapMin,room)) : room;
  const bottom=landscape&&!toolsOnMap ? 62 : 12;
  const top=safe.top+(short?8:12);
  const headerBottom=kind==='navigation'?top+turnHeight+12:top+56;
  // On taller devices both the next turn and the open controls fit.
  // On short ones the panel can slide over the turn, never over the map.
  const panelTop=floating && overlay-headerBottom-bottom>=340 ? headerBottom : top;
  const full=Math.max(0,overlay-panelTop-bottom);
  const left=safe.left+margin;
  const mapLeft=left+column+8;
  const mapRight=safe.right+Math.min(90,Math.max(12,(width-mapLeft-safe.right)*.23));
  return {floating,short,toolsOnMap,column,left,top,panelTop,bottom,full,mapLeft,mapRight};
}

// The spectator's map is already inside the side safe areas. On a short
// phone put the title and details in a single scrollable column. A pair of
// independent cards can otherwise overlap and cover the entire route.
export function sharedTripLayout(width:number,height:number,safe:{
  top:number;bottom:number;left:number;right:number;
},cardHeight:number){
  const w=Math.max(0,width-safe.left-safe.right);
  const h=Math.max(0,height-safe.top-safe.bottom);
  const side=w>=700 || (width>height && w>=380);
  const unified=side || h<480;
  const margin=h<450?10:16;
  const left=margin;
  const column=side ? Math.min(390,Math.round(w*.55)) : Math.max(0,w-2*margin);
  const top=safe.top+margin;
  const bottom=safe.bottom+margin;
  const maxHeight=Math.max(0,side ? h-margin*2 : h*.60);
  const padding=side
    ? {top:top+40,bottom:bottom+12,left:left+column+12,right:Math.min(48,w*.08)}
    : {top:top+(unified?12:110),bottom:bottom+Math.min(maxHeight,cardHeight)+16,left:24,right:24};
  return {side,unified,top,bottom,left,column,maxHeight,padding};
}

// Keep the tap target intact on a short screen. Compact mode has no
// scrolling details to reserve space for. Longer summaries can scroll.
export function rideSummaryLimit(full:number,header:number,expanded:boolean){
  const available=Math.max(0,full-header);
  const reserve=expanded?Math.min(60,Math.max(0,available-110)):0;
  return Math.max(0,available-reserve);
}

/** Leave space above the resting controls for the turn and its status.
 * The drag handle and primary action remain available at both densities. */
export function compactTripLayout(full:number,turnHeight:number,fontScale:number){
  const extra=Math.max(0,fontScale-1);
  // Budget for two lines before the first GPS instruction arrives. A
  // one-line turn should not cause the Trip heading to appear and vanish.
  const available=full-Math.max(turnHeight,108+60*extra)-8;
  return {
    gripOnly:available<180+54*extra,
    valuesOnly:available<138+52*extra,
  };
}

// The browser's portrait map uses four 44pt controls with dividers and a
// glass rim. A tall sheet can cover the lower controls. In that case use
// the same horizontal presentation as landscape, in the exposed map strip.
export function browserToolbar(headerTop:number,mapHeight:number,sheetHeight:number) {
  const edge=mapHeight-sheetHeight-12;
  const fullTop=headerTop+154;
  if(edge>=fullTop+200+10)return {rowTop:undefined,showStatus:true};
  if(edge>=fullTop+52+10)return {rowTop:fullTop,showStatus:true};
  return {rowTop:headerTop+60,showStatus:false};
}

// In landscape the toolbar and the sheet share a column. Use the actual
// overlay height (which excludes system tabs), not the full map's bounds.
export function rideSheetLayout(
  usableWidth:number, overlayHeight:number, headerTop:number, fontScale:number,
  landscape:boolean, wide:boolean, margin:number,
){
  const innerWidth = Math.max(0,usableWidth - margin*2);
  const preferred = landscape ? Math.min(340,usableWidth*.42+margin) : 390;
  const room = landscape ? Math.min(innerWidth,Math.max(preferred,usableWidth*.67)) : innerWidth;
  const column = wide ? Math.min(room,Math.max(preferred,Math.round(preferred*fontScale*.80))) : innerWidth;
  const stack = column < 42 + (60+78*fontScale)*2;
  const bottom = landscape ? 62 : 12;
  const above = overlayHeight - headerTop - bottom - 60;
  const keepWeather = above >= 156;
  const limit = Math.max(100,keepWeather ? above : above+60);
  // Match the visible sheet, including extra width at larger text sizes.
  // Leave room for the position marker even on narrow split screens.
  const mapLeft = wide ? Math.min(column + margin + 8, Math.max(0,usableWidth - 156)) : 24;
  return {column,stack,bottom,limit,keepWeather,mapLeft};
}

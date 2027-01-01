export function mapHeaderTop(_width:number,safeTop:number,bar?:{top:number;bottom:number}){return Math.max(safeTop,bar?.bottom??0)+8;}
export function libraryColumns(width:number){return width>=900?4:width>=700?3:1;}

// Standard tabs already place their entire bar (including the navigation
// inset) outside the map. A floating or hidden bar leaves it inside the map.
export function exploreBottomInset(safeBottom:number,overlayTabs:boolean,rideActive:boolean) {
  return overlayTabs || rideActive ? safeBottom : 0;
}

// Keep a usable map alongside a tall floating web panel. Short landscape
// phones still need the whole window for the expanded list.
export function browserSidePanel(width:number,height:number) {
  return width >= 1024 || (width >= 700 && height >= 520);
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

export function mapHeaderTop(_width:number,safeTop:number,bar?:{top:number;bottom:number}){return Math.max(safeTop,bar?.bottom??0)+8;}
export function libraryColumns(width:number){return width>=900?4:width>=700?3:1;}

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

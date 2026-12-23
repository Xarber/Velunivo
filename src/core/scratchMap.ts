import {latLngToCell,cellToBoundary,cellToLatLng,cellsToMultiPolygon,cellToParent,isValidCell,getResolution} from 'h3-js';
import {Coord,Fix} from './types';
import {distance} from './geo';
export const SCRATCH_RESOLUTION=10;
export interface ScratchedTile {firstVisited:number;lastVisited:number;modifiedAt?:number;firstRideId?:string;approximate?:boolean;}
export interface ScratchIndex {schema:1;resolution:10;resetAt:number;tiles:Record<string,ScratchedTile>;}
export type ScratchDisplay='never'|'home'|'always';
export const emptyScratch=(resetAt=0):ScratchIndex=>({schema:1,resolution:10,resetAt,tiles:{}});
export function scratchCell(c:Coord){return latLngToCell(c[1],c[0],SCRATCH_RESOLUTION);}
export const validScratchCoordinate=(c:unknown):c is Coord=>Array.isArray(c)&&c.length===2&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90;
export function parseScratch(value:unknown):ScratchIndex {if(!value||typeof value!=='object')return emptyScratch();const x=value as ScratchIndex;if(x.schema!==1||x.resolution!==10||!Number.isFinite(x.resetAt)||x.resetAt<0||!x.tiles||typeof x.tiles!=='object'||Array.isArray(x.tiles)||Object.keys(x.tiles).length>200000)throw new Error('Invalid scratch map data.');const tiles:ScratchIndex['tiles']={};for(const [id,t] of Object.entries(x.tiles)){if(!isValidCell(id)||getResolution(id)!==10||!t||!Number.isFinite(t.firstVisited)||!Number.isFinite(t.lastVisited)||t.firstVisited<0||t.lastVisited<t.firstVisited||(t.modifiedAt??t.lastVisited)<x.resetAt||t.modifiedAt!==undefined&&(!Number.isFinite(t.modifiedAt)||t.modifiedAt<t.lastVisited)||t.firstRideId!==undefined&&(typeof t.firstRideId!=='string'||t.firstRideId.length>100)||t.approximate!==undefined&&typeof t.approximate!=='boolean')throw new Error('Invalid scratch map data.');tiles[id]={firstVisited:t.firstVisited,lastVisited:t.lastVisited,...(t.modifiedAt!==undefined?{modifiedAt:t.modifiedAt}:{}),...(t.firstRideId?{firstRideId:t.firstRideId}:{}),approximate:t.approximate===true};}return {schema:1,resolution:10,resetAt:x.resetAt,tiles};}
export function mergeScratch(a:ScratchIndex,b:ScratchIndex):ScratchIndex {const out=emptyScratch(Math.max(a.resetAt,b.resetAt));for(const index of [a,b])for(const [id,t] of Object.entries(index.tiles)){if((t.modifiedAt??t.lastVisited)<out.resetAt)continue;const next={...t},old=out.tiles[id];if(!old){out.tiles[id]=next;continue;}const first=old.firstVisited<next.firstVisited||old.firstVisited===next.firstVisited&&(old.firstRideId??'')<=(next.firstRideId??'')?old:next;out.tiles[id]={...first,firstVisited:Math.min(old.firstVisited,next.firstVisited),lastVisited:Math.max(old.lastVisited,next.lastVisited),modifiedAt:Math.max(old.modifiedAt??old.lastVisited,next.modifiedAt??next.lastVisited),approximate:old.approximate===true||next.approximate===true};}return out;}
export function visitScratch(index:ScratchIndex,c:Coord,time:number,rideId?:string,approximate=false,modifiedAt=time):{index:ScratchIndex;added?:string}{if(!validScratchCoordinate(c)||!Number.isFinite(time)||modifiedAt<index.resetAt)return {index};const id=scratchCell(c),old=index.tiles[id];if(!old&&Object.keys(index.tiles).length>=200000)return {index};if(old&&time<=old.lastVisited&&time>=old.firstVisited)return {index};return {index:{...index,tiles:{...index.tiles,[id]:{firstVisited:Math.min(old?.firstVisited??time,time),lastVisited:Math.max(old?.lastVisited??time,time),modifiedAt:Math.max(old?.modifiedAt??old?.lastVisited??0,modifiedAt),firstRideId:old?.firstRideId||rideId,approximate:old?old.approximate===true||approximate:approximate}}},added:old?undefined:id};}
/** Raw GPS only: reject old/imprecise fixes, teleports and one-off tile-boundary jitter. */
export class ScratchFixGate {private previous?:Fix;private candidate?:{id:string;at:number};private current?:string;accept(f:Fix,now=Date.now()):boolean{if(!validScratchCoordinate(f.coordinate)||!Number.isFinite(f.timestamp)||f.timestamp>now+3000||now-f.timestamp>15000||!Number.isFinite(f.accuracy)||f.accuracy<0||f.accuracy>25||this.previous&&f.timestamp<=this.previous.timestamp)return false;const before=this.previous;if(before&&f.timestamp-before.timestamp<15000&&distance(before.coordinate,f.coordinate)/((f.timestamp-before.timestamp)/1000)>25)return false;this.previous=f;const id=scratchCell(f.coordinate);if(id===this.current)return true;const [lat,lon]=cellToLatLng(id),boundary=cellToBoundary(id),radius=Math.min(...boundary.map(([la,lo])=>distance([lon,lat],[lo,la])))*.84;const inside=distance(f.coordinate,[lon,lat])+f.accuracy<radius;if(!inside&&(!this.candidate||this.candidate.id!==id||f.timestamp-this.candidate.at<1500)){if(this.candidate?.id!==id)this.candidate={id,at:f.timestamp};return false;}this.current=id;this.candidate=undefined;return true;}}
export function scratchVisible(display:ScratchDisplay,navigating:boolean,viewer=false){return viewer||display==='always'||display==='home'&&!navigating;}
export interface ScratchGeometry {resolution?:number;type:'FeatureCollection';features:{type:'Feature';id:string;properties:{cell:string;opacity:number;highlight:boolean};geometry:{type:'Polygon';coordinates:Coord[][]}}[];}
/** Render continuous fog, keeping H3 indexing separate from its rounded presentation. */
const unionCache=new Map<string,Coord[][][]>(),projections=new Map<string,{center:[number,number];parents:Map<number,string>}>();
function projection(id:string){let item=projections.get(id);if(!item){item={center:cellToLatLng(id),parents:new Map()};if(projections.size>=50000)projections.delete(projections.keys().next().value!);projections.set(id,item);}return item;}
function displayCell(id:string,resolution:number){if(resolution===10)return id;const item=projection(id);let parent=item.parents.get(resolution);if(!parent){parent=cellToParent(id,resolution);item.parents.set(resolution,parent);}return parent;}
function roundedRing(ring:Coord[]):Coord[]{let points=ring.length>1&&ring[0][0]===ring.at(-1)![0]&&ring[0][1]===ring.at(-1)![1]?ring.slice(0,-1):ring;for(let pass=0;pass<2;pass++){const next:Coord[]=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];next.push([a[0]*.83+b[0]*.17,a[1]*.83+b[1]*.17],[a[0]*.17+b[0]*.83,a[1]*.17+b[1]*.83]);}points=next;}return [...points,points[0]];}
/** Display aggregation only. Stored GPS cells always remain at resolution 10. */
export function scratchDisplayResolution(bounds:[number,number,number,number]){const [w,s,e,n]=bounds,span=Math.max((e-w)*111320*Math.cos((s+n)*Math.PI/360),(n-s)*111320);return span>=18000?8:span>=5000?9:10;}
export function scratchTileVisits(index:ScratchIndex,id:string){const resolution=getResolution(id);if(resolution===10)return index.tiles[id];const children=Object.entries(index.tiles).filter(([key])=>cellToParent(key,resolution)===id).map(([,tile])=>tile);if(!children.length)return undefined;return {firstVisited:Math.min(...children.map(t=>t.firstVisited)),lastVisited:Math.max(...children.map(t=>t.lastVisited)),approximate:children.some(t=>t.approximate)};}
type Bounds=[number,number,number,number];
type Style='soft'|'crisp';

function footprint([west,south,east,north]:Bounds){
 const lat=(north+south)/2;
 const cos=Math.max(.05,Math.cos(lat*Math.PI/180));
 return {lat,lon:(east+west)/2,cos,span:Math.max(north-south,(east-west)*cos)};
}

/** Keep panel insets, GPS jitter and small pans inside the already rendered
 * window. Resolution always comes from the real camera, never the overscan. */
function withinCoverage(previous:Bounds,next:Bounds){
 if(next[2]<next[0] || next[3]<next[1] ||
   scratchDisplayResolution(previous)!==scratchDisplayResolution(next))return false;
 const a=footprint(previous),b=footprint(next);
 return a.span>0 && b.span>=a.span*.75 && b.span<=a.span*1.25 &&
   Math.max(Math.abs(a.lat-b.lat),Math.abs(a.lon-b.lon)*a.cos)<=a.span*.5;
}

/** One cache per mounted map. The original bounds still feed transit and the
 * camera. A new discovery or change of display style invalidates immediately. */
export function createScratchProjector(){
 let cached:{index:ScratchIndex;bounds:Bounds;marked:string;style:Style;tilted:boolean;geometry:ScratchGeometry}|undefined;
 return (index:ScratchIndex,bounds:Bounds,marked:string,style:Style='soft',tilted=false)=>{
   const previous=cached && withinCoverage(cached.bounds,bounds)?cached:undefined;
   if(previous && previous.index===index && previous.marked===marked &&
     previous.style===style && previous.tilted===tilted)return previous.geometry;
   const anchor=previous?.bounds??bounds;
   const geometry=scratchGeometry(index,anchor,marked?marked.split(','):[],style,tilted);
   cached={index,bounds:anchor,marked,style,tilted,geometry};
   return geometry;
 };
}

export function scratchGeometry(index:ScratchIndex,bounds:Bounds,highlight:readonly string[]=[],style:Style="soft",tilted=false):ScratchGeometry {
 const [west,south,east,north]=bounds;if(!bounds.every(Number.isFinite)||east<west||north<south)return {type:'FeatureCollection',features:[]};
 const resolution=scratchDisplayResolution(bounds),cellPad=resolution===8?.02:resolution===9?.008:.004;
 const {span,cos}=footprint(bounds);
 // A rotated, pitched view can expose ground well past the flat region.
 // Give nearby visited cells breathing room in every bearing, then carry
 // the cheap outer polygon much farther without computing more H3 unions.
 const pad=Math.max(cellPad,span*(tilted?2:1));
 const padLon=pad/cos;
 const ids=Object.keys(index.tiles).filter(id=>{
   const [lat,lon]=projection(id).center;
   return lat>=south-pad&&lat<=north+pad&&lon>=west-padLon&&lon<=east+padLon;
 });
 const displayIds=[...new Set(ids.map(id=>displayCell(id,resolution)))];
 const ring=style==='crisp'?(r:Coord[])=>r:roundedRing;const key=style+':'+resolution+':'+displayIds.join(',');let polygons=unionCache.get(key);if(!polygons){polygons=displayIds.length?(cellsToMultiPolygon(displayIds,true) as Coord[][][]).map(p=>p.map(ring)):[];if(unionCache.size>=8)unionCache.delete(unionCache.keys().next().value!);unionCache.set(key,polygons);}
 const reach=pad*3;
 const w=Math.max(-180,west-reach/cos),e=Math.min(180,east+reach/cos);
 const s=Math.max(-90,south-reach),n=Math.min(90,north+reach);
 const outer:Coord[]=[[w,s],[e,s],[e,n],[w,n],[w,s]];
 const feature=(id:string,rings:Coord[][],highlighted=false)=>({type:'Feature' as const,id,properties:{cell:id,opacity:1,highlight:highlighted},geometry:{type:'Polygon' as const,coordinates:rings}});
 const features=[feature('unexplored',[outer,...polygons.map(p=>p[0])])];
 // Islands inside explored loops stay covered; never silently mark the middle of a loop explored.
 for(const [i,polygon] of polygons.entries())for(let j=1;j<polygon.length;j++)features.push(feature(`island-${i}-${j}`,[polygon[j]]));
 const marked=[...new Set(highlight.filter(id=>index.tiles[id]).map(id=>displayCell(id,resolution)))];if(marked.length)for(const [i,polygon] of (cellsToMultiPolygon(marked,true) as Coord[][][]).entries())features.push(feature(`new-${marked[0]}-${marked.at(-1)}-${marked.length}-${i}`,polygon.map(ring),true));
 return {type:'FeatureCollection',resolution,features};
}

// SPDX-License-Identifier: AGPL-3.0-only
import {distance,project} from './geo';
import type {RoadPack} from './offlineRouting';
import type {Coord,Fix} from './types';
import {validCoordinate} from '../sharing/routeTrack';

export type Observation = {coordinate:Coord; at:number; accuracy?:number; breakBefore?:boolean; guide?:Coord[]};
type Hit = {line:Coord[]; index:number; coordinate:Coord};
const radius=(p:Observation)=>Math.max(3,Math.min(8,(p.accuracy??7)*.9));

export function separated(a:Observation,b:Observation){
  const elapsed=b.at-a.at;
  return !!b.breakBefore || elapsed<=0 || elapsed>=15_000 ||
    distance(a.coordinate,b.coordinate)>Math.min(160,elapsed*.025+2);
}

/** A guide is optional presentation data. Recheck even local files on import.
 * Require agreement in position, travel direction, length and continuity. */
export function plausibleGuide(a:Observation,b:Observation,line:unknown):line is Coord[]{
  if(!Array.isArray(line) || line.length<2 || line.length>24 || !line.every(validCoordinate) ||
    separated(a,b) || (a.accuracy??0)>25 || (b.accuracy??0)>25)return false;
  const from=line[0],to=line[line.length-1];
  if(distance(a.coordinate,from)>radius(a)||distance(b.coordinate,to)>radius(b))return false;
  const delta=distance(a.coordinate,b.coordinate);
  if(delta<2.5)return false;
  const axis=[a.coordinate,b.coordinate];
  let total=0;
  for(let i=1;i<line.length;i++){
    total+=distance(line[i-1],line[i]);
    if(total>delta*1.48+1)return false;
    if(i<line.length-1 && project(line[i],axis).crossTrack>Math.min(18,delta*.48+2))return false;
  }
  const along=project(to,axis).along-project(from,axis).along;
  return along>=delta*.56 && total>=delta*.6;
}

function section(a:Hit,b:Hit):Coord[]|undefined {
  if(a.line!==b.line||Math.abs(a.index-b.index)>22)return;
  const inner=a.index<b.index?a.line.slice(a.index+1,b.index+1):
    a.line.slice(b.index+1,a.index+1).reverse();
  return [a.coordinate,...inner,b.coordinate];
}

/** Reuse the projection already calculated by guidance. Store just the short
 * section witnessed by two fixes, never the unvisited rest of the itinerary. */
export class NavigationGuide {
  private last?:{hit:Hit;point:Observation};
  accept(fix:Fix,line:Coord[],hit:Omit<Hit,'line'>,breakBefore:boolean) {
    const point={at:fix.timestamp,coordinate:fix.coordinate,accuracy:fix.accuracy,breakBefore};
    const before=this.last,after={...hit,line};
    this.last={hit:after,point};
    if(!before || breakBefore || hit.index<before.hit.index)return;
    const guide=section(before.hit,after);
    if(plausibleGuide(before.point,point,guide))return guide;
  }
}

type Edge={line:Coord[]; index:number};
const cellMeters=48;

/** Index only the corridor around observed GPS samples. Saved paths and
 * downloaded OSM ways are references, never a request to find a new route. */
export class ReplayStreets {
  private xScale:number;
  private cells=new Map<string,Edge[]>();
  private entries=0;
  constructor(points:readonly Observation[]){
    this.xScale=Math.cos((points[0]?.coordinate[1]??0)*Math.PI/180)*111320/cellMeters;
    for(const {coordinate} of points)this.cells.set(this.cell(coordinate),[]);
  }
  private cell(p:Coord){return Math.floor(p[0]*this.xScale)+':'+Math.floor(p[1]*111320/cellMeters);}
  get full(){return this.entries>=60_000;}
  add(line:Coord[]){
    if(line.length<2 || line.length>100_000)return;
    for(let i=1;i<line.length && !this.full;i++){
      const a=line[i-1],b=line[i];
      if(!validCoordinate(a)||!validCoordinate(b))continue;
      const x=a[0]*this.xScale,y=a[1]*111320/cellMeters;
      const u=b[0]*this.xScale,v=b[1]*111320/cellMeters;
      if(Math.abs(x-u)>24||Math.abs(y-v)>24||x===u&&y===v)continue;
      let edge:Edge|undefined;
      const pad=.25;
      for(let col=Math.floor(Math.min(x,u)-pad);col<=Math.max(x,u)+pad;col++){
        for(let row=Math.floor(Math.min(y,v)-pad);row<=Math.max(y,v)+pad;row++){
          const cell=this.cells.get(col+':'+row);
          if(!cell || cell.length>=128)continue;
          cell.push(edge??={line,index:i-1});
          this.entries++;
        }
      }
    }
  }
  addPack(pack:RoadPack){
    const nodes=new Map<number,Coord>();
    for(const e of pack.elements)if(e.type==='node')nodes.set(e.id,[e.lon!,e.lat!]);
    for(const e of pack.elements){
      if(this.full)break;
      if(e.type!=='way'||!e.tags?.highway||['construction','proposed'].includes(e.tags.highway)||e.tags.area==='yes')continue;
      let line:Coord[]=[];
      for(const id of e.nodes??[]){
        const node=nodes.get(id);
        if(node)line.push(node);
        else{this.add(line);line=[];}
      }
      this.add(line);
    }
  }
  private closest(p:Observation):Hit|undefined {
    if((p.accuracy??0)>25)return;
    let best:Hit|undefined,near=radius(p),other=Infinity;
    for(const edge of this.cells.get(this.cell(p.coordinate))??[]){
      const {line,index}=edge;
      const hit=project(p.coordinate,[line[index],line[index+1]]);
      if(hit.crossTrack>near+2)continue;
      const distinct=best&&best.line!==line&&distance(best.coordinate,hit.coordinate)>2;
      if(hit.crossTrack<=near){
        if(distinct)other=Math.min(other,near);
        best={line,index,coordinate:hit.coordinate};
        near=hit.crossTrack;
      }else if(distinct)other=Math.min(other,hit.crossTrack);
    }
    // Equally plausible parallel streets are deliberately left as GPS.
    return other-near<1.8?undefined:best;
  }
  match(points:readonly Observation[]){
    let previous:Hit|undefined;
    return points.map((point,i)=>{
      const before=previous;
      previous=this.closest(point);
      if(!before||!previous||!i||point.breakBefore)return;
      const guide=section(before,previous);
      if(plausibleGuide(points[i-1],point,guide))return guide;
    });
  }
}

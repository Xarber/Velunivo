// SPDX-License-Identifier: AGPL-3.0-only
import type {AnalyticsPoint} from './advancedTelemetry';

export type ChartPoint=AnalyticsPoint & {distanceKm?:number;durationMinutes?:number};
export type ChartField=Exclude<keyof ChartPoint,'at'|'coordinate'|'mode'>;
export const plotHeight=134;
export const plotInset=7;
const validTime=(time:number)=>Number.isFinite(time)&&Math.abs(time)<=8.64e15;

/** One path per chart. Keep extrema and edges in each logical pixel. Every
 * valid source index remains selectable, even when absent from the SVG. */
export function telemetryPlot(points:readonly ChartPoint[],field:ChartField,width:number,scale=1,maxGap=15000){
  if(!(width>2*plotInset&&Number.isFinite(width)&&scale>0&&Number.isFinite(scale)))return null;
  let min=Infinity,max=-Infinity,from=Infinity,to=-Infinity,sorted=true;
  const valid:number[]=[];
  const measured=(index:number)=>(points[index][field]??NaN)*scale;
  for(let i=0;i<points.length;i++){
    const at=points[i].at;
    if(!validTime(at))continue;
    if(at<to)sorted=false;
    from=Math.min(from,at);
    to=Math.max(to,at);
    const v=measured(i);
    if(!Number.isFinite(v))continue;
    min=Math.min(min,v);
    max=Math.max(max,v);
    valid.push(i);
  }
  if(valid.length<2||!Number.isFinite(max-min))return null;
  if(!sorted)valid.sort((a,b)=>points[a].at-points[b].at);
  const xAt=(at:number)=>from===to?width/2:plotInset+(at-from)/(to-from)*(width-2*plotInset);
  const yAt=(value:number)=>min===max?plotHeight/2:plotHeight-plotInset-(value-min)/(max-min)*(plotHeight-2*plotInset);
  let lastGroup=-1,previous=-1,lastPixel=-1,group=0;
  let low=-1,high=-1,first=-1,last=-1,lowGroup=0,highGroup=0,firstGroup=0;
  const parts:string[]=[];
  const emit=(index:number,segment:number)=>{
    const x=xAt(points[index].at).toFixed(1),y=yAt(measured(index)).toFixed(1);
    // A very short round-capped stroke keeps an isolated observation visible.
    parts.push(lastGroup===segment?'L'+x+','+y:'M'+x+','+y+'h0.01');
    lastGroup=segment;
  };
  const flush=()=>{
    if(first<0)return;
    emit(first,firstGroup);
    if(low!==first&&low!==last&&points[low].at<=points[high].at)emit(low,lowGroup);
    if(high!==first&&high!==last&&high!==low)emit(high,highGroup);
    if(low!==first&&low!==last&&points[low].at>points[high].at)emit(low,lowGroup);
    if(last!==first)emit(last,group);
  };
  for(const i of valid){
    const at=points[i].at,pixel=Math.floor(xAt(at));
    if(pixel!==lastPixel)flush();
    // Unsorted input is ordered for lookup. A skipped source index still
    // breaks a line so missing telemetry is never silently interpolated.
    if(previous>=0&&(i!==previous+1||at-points[previous].at>maxGap))group++;
    if(pixel!==lastPixel){
      low=high=first=i;
      lowGroup=highGroup=firstGroup=group;
      lastPixel=pixel;
    }else{
      if(measured(i)<measured(low)){low=i;lowGroup=group;}
      if(measured(i)>measured(high)){high=i;highGroup=group;}
    }
    previous=last=i;
  }
  flush();
  const path=parts.join('');
  // Lower bound, with ties going to the earlier reading.
  function nearest(at:number){
    let lo=0,hi=valid.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(points[valid[mid]].at<at)lo=mid+1;else hi=mid;
    }
    if(lo>0&&(lo===valid.length||at-points[valid[lo-1]].at<=points[valid[lo]].at-at))lo--;
    return lo;
  }
  function pick(x:number){
    const fraction=Math.min(1,Math.max(0,(x-plotInset)/(width-2*plotInset)));
    return valid[nearest(from+(to-from)*fraction)];
  }
  function cursor(index:number|null){
    if(index===null||!points[index]||!validTime(points[index].at))return null;
    const at=points[index].at,raw=measured(index);
    let position=nearest(at);
    if(Number.isFinite(raw)){
      while(valid[position]!==index&&position+1<valid.length&&points[valid[position+1]].at===at)position++;
    }
    return {position,at,x:xAt(at),value:Number.isFinite(raw)?raw:undefined,y:Number.isFinite(raw)?yAt(raw):undefined};
  }
  return {min,max,from,to,path,valid,pick,cursor};
}

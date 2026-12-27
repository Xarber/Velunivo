// SPDX-License-Identifier: AGPL-3.0-only
import {plotHeight,plotInset,type ChartPoint} from './telemetryPlot';

export type ScatterField='speedKmh'|'battery'|'voltage'|'power'|'current'|'temperature';

/** At most one painted dot per 2 x 2 plot cells. Hit testing and accessible
 * stepping still refer to every measured pair, including repeated positions. */
export function scatterPlot(points:readonly ChartPoint[],xField:ScatterField,yField:ScatterField,width:number,scale=1){
  if(!Number.isFinite(width)||width<=2*plotInset||!Number.isFinite(scale)||scale<=0)return null;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const valid:number[]=[];
  for(let i=0;i<points.length;i++){
    const p=points[i],x=p[xField],y=p[yField];
    if(!Number.isFinite(p.at)||Math.abs(p.at)>8.64e15||x===undefined||y===undefined||
       !Number.isFinite(x)||!Number.isFinite(y*scale))continue;
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);
    minY=Math.min(minY,y*scale);maxY=Math.max(maxY,y*scale);
    valid.push(i);
  }
  if(valid.length<3||!Number.isFinite(maxX-minX)||!Number.isFinite(maxY-minY))return null;
  const xAt=(i:number)=>maxX===minX?width/2:plotInset+(points[i][xField]!-minX)/(maxX-minX)*(width-2*plotInset);
  const yAt=(i:number)=>maxY===minY?plotHeight/2:plotHeight-plotInset-(points[i][yField]!*scale-minY)/(maxY-minY)*(plotHeight-2*plotInset);
  const used=new Set<number>(),parts:string[]=[];
  for(const i of valid){
    const x=xAt(i),y=yAt(i);
    const cell=Math.floor(x/2)*plotHeight+Math.floor(y/2);
    if(used.has(cell))continue;
    used.add(cell);
    // A very short round-capped segment also works on native SVG renderers
    // which do not draw zero-length subpaths.
    parts.push('M'+x.toFixed(1)+' '+y.toFixed(1)+'h.1');
  }
  function pick(x:number,y:number){
    let best=valid[0],distance=Infinity;
    for(const i of valid){
      const d=(xAt(i)-x)**2+(yAt(i)-y)**2;
      if(d<distance){distance=d;best=i;}
    }
    return best;
  }
  function position(index:number){
    let a=0,b=valid.length;
    while(a<b){
      const mid=(a+b)>>>1;
      if(valid[mid]<index)a=mid+1;else b=mid;
    }
    return a;
  }
  function cursor(index:number|null){
    if(index===null||valid[position(index)]!==index)return null;
    return {x:points[index][xField]!,y:points[index][yField]!*scale,px:xAt(index),py:yAt(index),at:points[index].at};
  }
  return {valid,path:parts.join(''),minX,maxX,minY,maxY,pick,position,cursor};
}

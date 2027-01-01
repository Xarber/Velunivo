// SPDX-License-Identifier: AGPL-3.0-only
import {cumulative,distance,pointAt,project} from './geo';
import type {ReplayFrame} from './rideReplay';
import {type Observation,plausibleGuide,separated,type ReplayStreets} from './replayStreets';
import {validCoordinate} from '../sharing/routeTrack';
import type {Coord} from './types';

/** Keep a stationary period until its last held sample. Never move a replay
 * marker slowly down the road while the recording says it was stopped. */
export function replayObservations(frames:readonly ReplayFrame[]){
  const points:Observation[]=[];
  let hold:number|undefined;
  for(const {fix,at,sample,pathStep} of frames){
    if(!fix||!validCoordinate(fix.coordinate)||!Number.isFinite(at))continue;
    const prev=points.at(-1);
    if(prev&&at<=prev.at)continue;
    if(pathStep==='hold'){
      if(prev && fix.accuracy<=35)hold=at;
      continue;
    }
    if(prev && hold!==undefined && hold-prev.at>2000 && pathStep!=='break'){
      points.push({coordinate:prev.coordinate,at:hold,accuracy:prev.accuracy});
    }
    hold=undefined;
    points.push({coordinate:fix.coordinate,at,accuracy:fix.accuracy,guide:sample.replayGuide,
      breakBefore:pathStep==='break'});
  }
  return points;
}

// Remove small lateral wobble, keeping genuine corners and endpoints.
// The recorded fixes, timestamps, displayed distance and scratch tiles never change.
function softened(points:readonly Observation[],i:number):Coord {
  const a=points[i-1],p=points[i],b=points[i+1];
  if(!a||!b||separated(a,p)||separated(p,b))return p.coordinate;
  const foot=project(p.coordinate,[a.coordinate,b.coordinate]);
  if(foot.along<2 || foot.total-foot.along<2 || foot.total>65 ||
    foot.crossTrack>Math.min(3.5,(p.accuracy??5)*.45,foot.total*.15))return p.coordinate;
  return foot.coordinate;
}

type Span = {line:Coord[];lengths:number[]};
/** The map and the timeline marker use exactly the same geometry. When
 * references disagree at a junction, retain GPS for that junction. */
export function replayPath(points:readonly Observation[],references?:ReplayStreets) {
  const candidates=references?.match(points);
  let guided=0,local=0;
  const guides=points.map((p,i)=>{
    if(!i)return;
    if(plausibleGuide(points[i-1],p,p.guide)){guided++;return p.guide;}
    const road=candidates?.[i];
    if(road){local++;return road;}
  });
  const positions=points.map((point,i)=>{
    const from=guides[i]?.at(-1),to=guides[i+1]?.[0];
    if(from&&to&&distance(from,to)>2)return point.coordinate;
    return from??to??softened(points,i);
  });
  const segments:Coord[][]=[];
  const spans:(Span|undefined)[]=[];
  for(let i=0;i<points.length;i++){
    const current=positions[i];
    if(!i||separated(points[i-1],points[i])){
      segments.push([current]);
      continue;
    }
    const segment=segments[segments.length-1],guide=guides[i];
    const line=guide&&guide.length>2 ? [positions[i-1],...guide.slice(1,-1),current] : [positions[i-1],current];
    for(let n=1;n<line.length;n++){
      if(distance(segment[segment.length-1],line[n])>.05)segment.push(line[n]);
    }
    spans[i]={line,lengths:cumulative(line)};
  }
  function positionAt(at:number){
    let low=0,high=points.length;
    while(low<high){
      const mid=(low+high)>>>1;
      if(points[mid].at<=at)low=mid+1;else high=mid;
    }
    if(low===0)return;
    const span=spans[low],start=points[low-1].at;
    if(!span || at===start)return positions[low-1];
    const fraction=(at-start)/(points[low].at-start);
    return pointAt(span.line,fraction*span.lengths[span.lengths.length-1],span.lengths);
  }
  return {segments,positionAt,guided,local};
}

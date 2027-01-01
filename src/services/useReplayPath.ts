// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useState} from 'react';
import {routeBounds} from '../core/geo';
import {replayPath} from '../core/replayPath';
import {type Observation,ReplayStreets} from '../core/replayStreets';
import {replayRoadPacks} from './offlineRouting';
import {recentReplayRoutes} from './routeLibrary';
import type {Coord,Route} from '../core/types';

type Fit = {points:readonly Observation[];path:ReturnType<typeof replayPath>};

/** Paint the recorded path immediately. Enrich it once per replay, never
 * per playback tick. Leaving the view abandons pending storage reads. */
export function useReplayPath(points:readonly Observation[],fallback:Coord[][]|undefined,
  id:string,name:string,active:boolean){
  const [fit,setFit]=useState<Fit>();
  const recorded=useMemo(()=>replayPath(points),[points]);
  const path=fit?.points===points?fit.path:recorded;
  useEffect(()=>{
    if(!active || fit?.points===points || points.length<2 || recorded.guided===points.length-1)return;
    let current=true;
    async function read(){
      const saved=await recentReplayRoutes().catch(()=>[]);
      if(!current)return;
      const streets=new ReplayStreets(points);
      for(const route of saved){
        if(!current||streets.full)break;
        if(route.source!=='gpx')streets.add(route.coordinates);
      }
      const bounds=routeBounds(points.map(p=>p.coordinate));
      for await(const pack of replayRoadPacks(bounds,()=>current&&!streets.full)){
        if(!current)return;
        streets.addPack(pack);
        await new Promise<void>(resolve=>setTimeout(resolve,0));
      }
      if(!current)return;
      const matched=replayPath(points,streets);
      setFit({points,path:matched.local?matched:recorded});
    }
    const timer=setTimeout(()=>void read().catch(()=>{if(current)setFit({points,path:recorded});}),0);
    return ()=>{current=false;clearTimeout(timer);};
  },[active,fit,points,recorded]);
  const overlay=useMemo(()=>{
    const lines=points.length?path.segments:fallback??[];
    const coordinates=lines.flat();
    const route:Route|null=coordinates.length>1?{id:'replay-'+id,name,kind:'track',source:'gpx',
      coordinates,steps:[],details:{},warnings:[]}:null;
    return {route,routes:route?[route]:[],trace:{replay:lines}};
  },[points,path,fallback,id,name]);
  return {...overlay,path};
}

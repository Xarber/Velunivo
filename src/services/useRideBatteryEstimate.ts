// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createBatteryTraining,rememberedCharge} from '../core/batteryTraining';
import {type BatteryCurve,consumeEstimatedCharge} from '../core/rideBatteryEstimate';
import {observeCollection} from '../core/libraryPreview';
import {getAppDataRevision,subscribeDataChange} from './dataChange';
import {useLastBattery} from './lastBattery';
import {presentationRides,rideSamples,subscribeRideResults} from './rideHistory';
import {useRideChrome} from './rideLock';

const train=createBatteryTraining(rideSamples);
const anchors=new Map<string,{timestamp:number;meters:number}>();

export function useRideBatteryEstimate(id:string,meters:number|undefined,now:number,connected:boolean,enabled:boolean){
  const last=useLastBattery(id),active=useRideChrome().active,previousActive=useRef(active);
  const generation=useSyncExternalStore(subscribeDataChange,getAppDataRevision,getAppDataRevision);
  const [trained,setTrained]=useState<{id:string;generation:number;curve:BatteryCurve|null}>();
  const initial=rememberedCharge(last,now);
  const needed=enabled&&initial!==null&&id!=='sharing-scooter'&&!connected;
  useEffect(()=>{
    if(!active&&previousActive.current)anchors.delete(id);
    previousActive.current=active;
    if(active&&connected&&last&&meters!==undefined){
      if(anchors.get(id)?.timestamp!==last.timestamp)anchors.set(id,{timestamp:last.timestamp,meters});
    }
  },[active,id,connected,last,meters]);
  useEffect(()=>{
    if(!needed)return;
    const controller=new AbortController();
    const stop=observeCollection(async()=>{
      const history=await presentationRides();
      return [await train(id,history,generation,controller.signal)];
    },subscribeRideResults,([curve])=>setTrained({id,generation,curve}),()=>setTrained(undefined));
    return ()=>{controller.abort();stop();};
  },[id,generation,needed]);
  const curve=trained?.id===id&&trained.generation===generation?trained.curve:null;
  if(!needed||initial===null||!last||!curve)return null;
  const anchor=anchors.get(id);
  const distance=active?Math.max(0,(meters??0)-(anchor?.timestamp===last.timestamp?anchor.meters:0)):0;
  const percent=consumeEstimatedCharge(initial,distance,curve);
  return percent===null?null:{
    percent,count:curve.count,timestamp:last.measuredAt??last.timestamp,lastPercent:last.measuredPercent??last.percent,
  };
}

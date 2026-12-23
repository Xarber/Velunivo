// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {AppState, Platform} from 'react-native';
import {rideOutlook, sampleForecasts, type VehicleKind} from '../core/rideWeather';
import {nearbyWeatherArea} from '../core/weatherForecast';
import type {Fix} from '../core/types';
import {createWeatherClient, weatherKey, type WeatherReport} from './weatherClient';

export const WEATHER_SETTING='ride-weather-opt-in-v1';
const client=createWeatherClient(Platform.OS!=='web');
type Permission = {enabled:boolean;ready:boolean;saving:boolean;error:boolean};
const initial:Permission={enabled:false,ready:false,saving:false,error:false};
let permission=initial;
let loading=false;
const listeners=new Set<()=>void>();
function publish(next:Permission){permission=next;for(const listener of listeners)listener();}
function subscribe(listener:()=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}
function loadPermission(){
  if(loading || permission.ready)return;
  loading=true;
  void AsyncStorage.getItem(WEATHER_SETTING)
    .then(value=>publish({...initial,ready:true,enabled:value==='true'}))
    .catch(()=>publish({...initial,ready:true,error:true}));
}
export function useWeatherPermission(){
  useEffect(loadPermission,[]);
  return useSyncExternalStore(subscribe,()=>permission,()=>initial);
}
export async function setWeatherPermission(enabled:boolean){
  if(permission.saving || !permission.ready)return;
  if(!enabled)client.clear();
  publish({...permission,enabled:false,saving:true,error:false});
  try{
    await AsyncStorage.setItem(WEATHER_SETTING,String(enabled));
    publish({...initial,ready:true,enabled});
  }catch{
    publish({...initial,ready:true,error:true});
  }
}

function subscribeVisibility(listener:()=>void){
  const sub=AppState.addEventListener('change',listener);
  return ()=>sub.remove();
}
const visible=()=>AppState.currentState==='active';
type Result=WeatherReport & {key:string};
export function useRideWeather(fix:Fix|null,kind:VehicleKind,now:number,enabled:boolean,sample:boolean){
  const foreground=useSyncExternalStore(subscribeVisibility,visible,()=>false);
  const area=enabled && foreground && !sample?nearbyWeatherArea(fix,now):undefined;
  const lat=area?.lat, lon=area?.lon;
  const key=area?weatherKey(area):undefined;
  const [snapshot,setSnapshot]=useState<Result>();
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(lat===undefined || lon===undefined || !key)return;
    const target={lat,lon}, id=key;
    const controller=new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function refresh(manual=false){
      if(!visible() || !permission.enabled || controller.signal.aborted)return;
      void client.read(target,controller.signal,report=>{
        if(controller.signal.aborted || !permission.enabled)return;
        setSnapshot({...report,key:id});
        if(!report.loading){
          timer=setTimeout(()=>refresh(),Math.max(1000,report.retryAt-Date.now()));
        }
      },manual);
    }
    refresh(attempt>0);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[lat,lon,key,attempt]);
  const tick=Math.floor(now/60000);
  const demo=useMemo(()=>sample?sampleForecasts(tick*60000):undefined,[tick,sample]);
  const report=key && snapshot?.key===key?snapshot:undefined;
  const forecasts=demo??report?.forecasts;
  const outlook=useMemo(()=>forecasts?.length?rideOutlook(forecasts,kind,tick*60000):undefined,[forecasts,kind,tick]);
  return {outlook,forecasts,waiting:!area && !sample,stale:!!report?.stale,
    loading:!!area && (!report || report.loading),refresh:()=>retry(n=>n+1)};
}

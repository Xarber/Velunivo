// SPDX-License-Identifier: AGPL-3.0-only
import {APP_VERSION} from '../core/appVersion';
import {HOUR, forecastUrl, parseWeather, type Forecast, type WeatherArea, type WeatherProvider} from '../core/weatherForecast';

const providers: WeatherProvider[]=['openMeteo','metNorway'];
const minute=60000;
type Entry = { forecast?: Forecast; refresh: number; failed?: boolean };
export type WeatherReport = { forecasts: Forecast[]; stale: boolean; retryAt:number; loading:boolean };

export function weatherKey(area: WeatherArea) {
  return [area.lat,area.lon].map(n=>(Math.round(n*20)/20).toFixed(2)).join(',');
}

// Per-provider cooldowns survive navigation between tabs. The cache and its
// rounded area identifiers live only for this process and are cleared on opt-out.
export function createWeatherClient(native:boolean, request:typeof fetch=fetch, clock=Date.now, timeout=7000) {
  const cache=new Map<string, Partial<Record<WeatherProvider,Entry>>>();
  const pending=new Set<AbortController>();
  function clear(){
    cache.clear();
    for(const operation of pending)operation.abort();
    pending.clear();
  }
  async function read(area:WeatherArea,signal:AbortSignal,notify:(report:WeatherReport)=>void,retry=false) {
    if(signal.aborted)return;
    const key=weatherKey(area);
    const bucket=cache.get(key)??{};
    cache.delete(key);
    cache.set(key,bucket);
    if(cache.size>4)cache.delete(cache.keys().next().value!);
    const alive=()=>!signal.aborted && cache.get(key)===bucket;
    const publish=(loading:boolean)=>{
      if(!alive())return;
      const now=clock();
      const available=providers.flatMap(p=> {
        const f=bucket[p]?.forecast;
        return f && f.received<=now && now-f.received<2*HOUR? [f]:[];
      });
      const fresh=available.filter(f=>!bucket[f.provider]?.failed && bucket[f.provider]!.refresh>now);
      // Do not mix yesterday's result or a failed refresh with a current source.
      const forecasts=fresh.length?fresh:available;
      const retryAt=Math.min(...providers.map(p=>bucket[p]?.refresh??now),...forecasts.map(f=>f.received+2*HOUR));
      notify({forecasts,stale:!fresh.length&&available.length>0,loading,retryAt});
    };
    const due=providers.filter(p=>{
      const entry=bucket[p];
      return !entry || entry.refresh<=clock() || (retry && entry.failed && entry.refresh<=clock()+5*minute);
    });
    publish(due.length>0);
    await Promise.all(due.map(async provider=>{
      const operation=new AbortController();
      pending.add(operation);
      const stop=()=>operation.abort();
      signal.addEventListener('abort',stop);
      const timer=setTimeout(stop,timeout);
      let cooldown=5*minute;
      try{
        const response=await request(forecastUrl(provider,area),{
          signal:operation.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
          headers:native?{'User-Agent':'Velunivo/'+APP_VERSION+' (https://github.com/Xarber/Velunivo)'}:undefined,
        });
        if(response.status===429 || response.status===403)cooldown=HOUR;
        if(!response.ok || Number(response.headers.get('Content-Length'))>500000)throw new Error();
        const body=await response.text();
        const now=clock();
        const forecast=body.length<=500000 && parseWeather(provider,JSON.parse(body),now);
        if(!forecast || operation.signal.aborted)throw new Error();
        if(!alive())return;
        const expires=Date.parse(response.headers.get('Expires')??'');
        const refresh=Math.max(now+30*minute,Number.isFinite(expires)?expires:0)+Math.floor(Math.random()*minute);
        bucket[provider]={forecast,refresh};
      }catch{
        // Never log a provider URL, coordinates or an untrusted response.
        if(alive())bucket[provider]={forecast:bucket[provider]?.forecast,failed:true,refresh:clock()+cooldown};
      }finally{
        clearTimeout(timer);
        signal.removeEventListener('abort',stop);
        pending.delete(operation);
      }
      publish(true);
    }));
    publish(false);
  }
  return {read,clear};
}

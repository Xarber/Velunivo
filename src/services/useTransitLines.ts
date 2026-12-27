import {SHARE_ORIGIN} from '../sharing/model';
import {Platform} from 'react-native';import {APP_VERSION} from '../core/appVersion';
import {useCallback,useEffect,useRef,useState} from 'react';import {transitGeometry,transitQueryTiles,mergeTransit} from '../core/transitLines';import {requestJson} from './request';import {ViewportRequests} from '../core/viewportRequests';
const empty=transitGeometry([]),cooldown=new Map<string,number>();
async function load(key:string,signal:AbortSignal){if(!process.env.EXPO_PUBLIC_OVERPASS_URL){let supported=false;try{const {response,body}=await requestJson(`${SHARE_ORIGIN}/api/transit?bbox=${key}`,{signal},18000);supported=response.status!==404;if(response.ok&&!body.remark&&Array.isArray(body.elements))return transitGeometry(body.elements);}catch{if(signal.aborted)throw new Error('Viewport request cancelled');}if(supported)throw new Error('Transit map service unavailable');}const [west,south,east,north]=key.split(',').map(Number),query=`[out:json][timeout:8][maxsize:67108864];way[railway~"^(rail|subway|light_rail|tram|monorail)$"](${south},${west},${north},${east});out tags geom;`,providers=process.env.EXPO_PUBLIC_OVERPASS_URL?[process.env.EXPO_PUBLIC_OVERPASS_URL]:['https://overpass.private.coffee/api/interpreter','https://overpass-api.de/api/interpreter'];for(const url of providers){if((cooldown.get(url)??0)>Date.now())continue;if(signal.aborted)throw new Error('Viewport request cancelled');try{const {response,body}=await requestJson(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json',...(Platform.OS==='web'?{}:{'User-Agent':`Velunivo/${APP_VERSION} (+https://github.com/Xarber/Velunivo)`})},body:`data=${encodeURIComponent(query)}`,signal},10000);if(response.ok&&!body.remark&&Array.isArray(body.elements))return transitGeometry(body.elements);cooldown.set(url,Date.now()+30000);}catch{if(!signal.aborted)cooldown.set(url,Date.now()+30000);/* Preserve completed cells when a provider is unavailable. */}}throw new Error('Transit map service unavailable');}
const requests=new ViewportRequests(load,value=>value.features.reduce((sum,f)=>sum+f.geometry.coordinates.length,0));
// Keep requests shared while panning. A disabled overlay, a preview and
// world-scale views without query cells do not own retry timers or requests.
export function useTransitLines(enabled:boolean,bounds:[number,number,number,number]) {
  const [data,setData]=useState(()=>empty);
  const held=useRef(new Map<string,()=>void>());
  const desired=useRef(new Set<string>());
  const key=enabled?transitQueryTiles(bounds).join('|'):'';
  const active=!!key;

  const acquire=useCallback((id:string)=>{
    if(held.current.has(id))return;
    const request=requests.acquire(id);
    held.current.set(id,request.release);
    void request.promise.then(next=>{
      if(held.current.get(id)===request.release && desired.current.has(id))setData(old=>mergeTransit(old,next));
    }).catch(()=>{
      if(held.current.get(id)===request.release){
        held.current.delete(id);
        request.release();
      }
    });
  },[]);
  useEffect(()=>{
    if(!active)return;
    const retained=held.current;
    const retry=setInterval(()=>desired.current.forEach(acquire),20000);
    return ()=>{
      clearInterval(retry);
      desired.current.clear();
      for(const release of retained.values())release();
      retained.clear();
    };
  },[active,acquire]);
  useEffect(()=>{
    if(!key)return;
    const timer=setTimeout(()=>{
      const wanted=new Set(key.split('|'));
      desired.current=wanted;
      for(const [id,release] of held.current)if(!wanted.has(id)){
        release();
        held.current.delete(id);
      }
      wanted.forEach(acquire);
    },350);
    return ()=>clearTimeout(timer);
  },[key,acquire]);
  return enabled?data:empty;
}

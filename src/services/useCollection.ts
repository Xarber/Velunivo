// SPDX-License-Identifier: AGPL-3.0-only
import {useCallback,useState} from 'react';
import {AppState,Platform} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {observeCollection} from '../core/libraryPreview';
import {recordedRides,subscribeRides} from './rideHistory';

export function useCollection<T>(
  read:()=>Promise<T[]>,subscribe:(notify:()=>void)=>()=>void,enabled=true,
){
  return useFocusedResource<T[]>([],read,subscribe,enabled);
}

export function useFocusedResource<T>(
  initial:T,read:()=>Promise<T>,subscribe:(notify:()=>void)=>()=>void,enabled=true,
){
  const [data,setData]=useState<{items:T;loaded:boolean;failed:boolean}>({items:initial,loaded:false,failed:false});
  useFocusEffect(useCallback(()=>{
    if(!enabled)return;
    return observeCollection(read,subscribe,
      items=>setData({items,loaded:true,failed:false}),
      ()=>setData(old=>({...old,failed:true})));
  },[read,subscribe,enabled]));
  return data;
}

export function watchHistory(refresh:()=>void,subscribe=subscribeRides){
  const stop=subscribe(refresh);
  const app=AppState.addEventListener('change',state=>{if(state==='active')refresh();});
  const changed=(event:StorageEvent)=>{if(event.key===null||event.key==='ride-history-ids-v1'||event.key.startsWith('ride-summary-v1:'))refresh();};
  if(Platform.OS==='web')window.addEventListener('storage',changed);
  return ()=>{
    stop();
    app.remove();
    if(Platform.OS==='web')window.removeEventListener('storage',changed);
  };
}

export function useRideSummaries(enabled=true){
  return useCollection(recordedRides,watchHistory,enabled);
}

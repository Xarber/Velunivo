// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {View} from 'react-native';
import {bluetoothBridge} from '../bluetooth/service';
import {NEAR_DBM,signalReading} from '../bluetooth/plugins/proximityPolicy';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {usePalette} from './ui';

function signalSelector(id:string){
  let previous:ReturnType<typeof signalReading>;
  return ()=>{
    const signal=signalReading(bluetoothBridge.getSnapshot(),id);
    if(previous?.timestamp!==signal?.timestamp||previous?.value!==signal?.value)previous=signal;
    return previous;
  };
}

/** Intentionally only mounted on the selected vehicle's settings screen. */
export default function VehicleSignalMeter({id}:{id:string}){
  const p=usePalette();
  const [,refresh]=useState(0);
  const select=useMemo(()=>signalSelector(id),[id]);
  const reading=useSyncExternalStore(bluetoothBridge.subscribe,select,()=>undefined);
  const at=reading?.timestamp;
  useEffect(()=>{
    if(!at)return;
    const timeout=setTimeout(()=>refresh(n=>n+1),Math.max(1,at+15001-Date.now()));
    return ()=>clearTimeout(timeout);
  },[at]);
  if(!reading)return null;
  const label=t('Bluetooth signal'),value=reading.value+' dBm';
  return <View accessible accessibilityLabel={label+', '+value}
    style={{flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:10}}>
    <Ionicons name="bluetooth-outline" size={18} color={p.muted}/>
    <Text style={{flex:1,color:p.muted,fontSize:14}}>{label}</Text>
    <Text style={{color:p.text,fontVariant:['tabular-nums']}}>{value}</Text>
    <View style={{flexDirection:'row',alignItems:'flex-end',gap:3}}>
      {[-126,-87,-75,-65,NEAR_DBM].map((level,i)=><View key={level} style={{
        borderRadius:2,width:4,height:5+3*i,backgroundColor:reading.value>=level?p.accent:p.line,
      }}/>)}
    </View>
  </View>;
}

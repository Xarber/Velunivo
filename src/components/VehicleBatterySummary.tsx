// SPDX-License-Identifier: AGPL-3.0-only
import React,{useMemo,useSyncExternalStore} from 'react';
import {StyleSheet,View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {batteryDisplay,batterySymbol} from '../bluetooth/batteryDisplay';
import {canPairVehicle} from '../bluetooth/policy';
import {metricVisible} from '../bluetooth/preferences';
import {useBluetoothPreferences} from '../bluetooth/react';
import {bluetoothBridge} from '../bluetooth/service';
import {useGroupClock} from '../groups/useGroupClock';
import {languageTag,t} from '../i18n/core';
import {useLastBattery} from '../services/lastBattery';
import Text from './LocalizedText';
import {usePalette} from './ui';

function Label({percent,charging=false,label,live=false}:{
  percent:number;charging?:boolean;label:string;live?:boolean;
}){
  const p=usePalette();
  const color=charging?(p.dark?'#65DB96':'#176C3A'):live?p.accent:p.muted;
  return <View style={s.line}>
    <Ionicons aria-hidden name={batterySymbol(percent,charging)} size={17} color={color}/>
    <Text translate={false} style={[s.text,{color}]}>{t(label)} · {Math.round(percent)}%</Text>
  </View>;
}

function LastBattery({vehicleId}:{vehicleId:string}){
  const p=usePalette(),last=useLastBattery(vehicleId);
  if(!last)return null;
  const at=last.measuredAt??last.timestamp;
  return <View style={{gap:2}}>
    <Label percent={last.measuredPercent??last.percent} label="Last battery reading"/>
    <Text translate={false} style={[s.when,{color:p.muted}]}>
      {new Date(at).toLocaleString(languageTag(),{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
    </Text>
    {last.source==='manual' && <Text translate={false} style={[s.text,{color:p.muted}]}>{t('Estimated remaining')} · {Math.round(last.percent)}%</Text>}
  </View>;
}

function VisibleBattery({vehicleId,showCharging}:{vehicleId:string;showCharging:boolean}){
  const read=useMemo(()=>{
    const select=batteryDisplay(vehicleId,showCharging);
    return ()=>select(bluetoothBridge.getSnapshot(),Date.now());
  },[vehicleId,showCharging]);
  const live=useSyncExternalStore(bluetoothBridge.subscribe,read,()=>undefined);
  // Expire a live label even if the radio silently stops reporting. Parked
  // vehicles need neither the clock nor a subscription to unrelated history.
  useGroupClock(!!live);
  return live?<Label percent={live.percent} charging={live.charging}
    label={live.simulated?'Simulated battery':'Live battery'} live/>:<LastBattery vehicleId={vehicleId}/>;
}
export default function VehicleBatterySummary({vehicleId}:{vehicleId:string}){
  const {preferences}=useBluetoothPreferences();
  if(!canPairVehicle(vehicleId) || !metricVisible(preferences,'batteryPercent'))return null;
  return <VisibleBattery vehicleId={vehicleId} showCharging={metricVisible(preferences,'charging')}/>;
}
const s=StyleSheet.create({
  line:{flexDirection:'row',alignItems:'center',gap:6},
  text:{fontSize:13,lineHeight:18,fontWeight:'500',flexShrink:1,fontVariant:['tabular-nums']},
  when:{fontSize:12,lineHeight:16,paddingStart:23},
});

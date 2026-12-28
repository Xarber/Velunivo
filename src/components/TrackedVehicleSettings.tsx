// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useState,useSyncExternalStore} from 'react';
import {Switch,View} from 'react-native';
import {bluetoothBridge as bridge} from '../bluetooth/service';
import {useBluetoothPreferences} from '../bluetooth/react';
import {trackedHandle} from '../core/vehicleTracking';
import type {AccountStatus} from '../services/accountSync';
import {useStore} from '../services/store';
import {selectTracking,subscribeTracking,trackingState} from '../services/trackedPreferences';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import {styles,usePalette} from './ui';

type Props={status:AccountStatus;busy:boolean;requestAccess:()=>void};

export default function TrackedVehicleSettings({status,busy,requestAccess}:Props){
  const p=usePalette();
  const {vehicles}=useStore();
  const {associationsReady}=useBluetoothPreferences();
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState(false);
  const state=useSyncExternalStore(subscribeTracking,trackingState,trackingState);
  const {binding,account,canTrack}=status;
  useSyncExternalStore(bridge.subscribe,()=>vehicles.map(v=>bridge.association(v.id)?.associatedAt).join(','),()=>'');
  if(!account||!binding)return null;
  const seen=new Set<string>();
  const paired=vehicles.flatMap(v=>{
    const handle=trackedHandle(account,bridge.association(v.id));
    if(!handle||seen.has(handle))return [];
    seen.add(handle);
    return [{handle,name:v.name}];
  });
  const ready=state.ready&&state.binding===binding&&state.account===account&&associationsReady;
  const needsAccess=!canTrack||paired.some(({handle})=>['401','403'].includes(state.devices[handle]?.error??''));
  const disabled=saving||busy;
  return <View style={[styles.card,{backgroundColor:p.card,gap:8}]}>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
      <Ionicons name="locate-outline" size={21} color={p.accent}/>
      <Text style={{flex:1,color:p.text,fontWeight:'700'}}>Tracked vehicles</Text>
    </View>
    <Text style={{color:p.muted}}>For each vehicle you choose, X-Center ID saves the phone’s location while Bluetooth is connected, plus available battery, estimated range and odometer readings.</Text>
    {needsAccess&&<PressMotion disabled={disabled} accessibilityRole="button" onPress={requestAccess}
      style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:8}}>
      <Ionicons name="shield-checkmark-outline" size={19} color={p.accent}/>
      <Text style={{color:p.accent,fontWeight:'600',flex:1}}>Allow tracked items in X-Center ID</Text>
    </PressMotion>}
    {canTrack&&ready&&paired.length===0&&<Text style={{color:p.muted}}>Pair a personal vehicle to choose what to share.</Text>}
    {canTrack&&ready&&paired.map(({handle,name})=>{
      const row=state.devices[handle];
      return <View key={handle} style={{flexDirection:'row',alignItems:'center',gap:10,minHeight:48}}>
        <View style={{flex:1,gap:4}}>
          <Text translate={false} style={{fontWeight:'600',color:p.text}}>{name}</Text>
          {row?.on&&row.error?<Text accessibilityLiveRegion="polite" style={{color:p.muted}}>{row.error==='410'
            ?'The linked item is missing. Check Tracked items in X-Center ID.'
            :'Location sharing paused. Check your connection and account permissions.'}</Text>:
          row?.on&&<Text style={{color:p.muted}}>{row.last?t('Last seen')+' · '+new Date(row.last).toLocaleString():
            t('Waiting for Bluetooth and a fresh location')}</Text>}
        </View>
        <Switch accessibilityLabel={t('Share last location')+' · '+name} value={!!row?.on}
          disabled={disabled} onValueChange={on=>{
            setSaving(true);setError(false);
            void selectTracking(binding,handle,on).catch(()=>setError(true)).finally(()=>setSaving(false));
          }}/>
      </View>;
    })}
    {error&&<Text accessibilityLiveRegion="polite" style={{color:p.text}}>Could not save your sharing preference. Please try again.</Text>}
    <Text style={{color:p.muted}}>Turning this off stops updates from this device. Earlier locations remain in Tracked items.</Text>
  </View>;
}

// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useCallback} from 'react';
import {ActivityIndicator,View} from 'react-native';
import {useBluetoothVehicle} from '../bluetooth/react';
import {requestRideLights,useShfw} from '../bluetooth/plugins/useShfw';
import type {Pro2Controls,ShfwState} from '../bluetooth/plugins/pro2Controls';
import type {ProfileNumber} from '../bluetooth/plugins/pro2ShfwLayout';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import ShfwProfilePicker,{profileTitle} from './ShfwProfilePicker';
import {Button,styles,usePalette} from './ui';

export function ShfwStatus({hardware,state}:{hardware:Pro2Controls;state:ShfwState}) {
  const p=usePalette();
  const feedback=state.lightResult==='preserved'?'Always on was already enabled. Your preference was kept.':
    state.lightResult==='restored'?'Light preference restored.':
    state.lightResult==='released'?'Check both lights. Velunivo can’t verify them. Use the power button to turn them off.':undefined;
  if (state.busy) return <View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
    <ActivityIndicator color={p.accent}/>
    <Text accessibilityLiveRegion="polite" style={{color:p.text,flex:1,fontSize:13}}>
      {state.busy==='lights'?'Requesting both lights…':state.busy==='restore'?'Restoring light preference…':'Checking scooter settings…'}
    </Text>
  </View>;
  return <View style={{gap:8}}>
    {(state.error||feedback) && <Text accessibilityRole={state.error?'alert':undefined} accessibilityLiveRegion="polite"
      style={{color:state.error?(p.dark?'#FFB56D':'#994200'):p.text,fontSize:14}}>{state.error||feedback}</Text>}
    {state.recovery && <Text style={{color:p.text,fontSize:13}}>A previous light command was interrupted. Restore clears only the temporary Always on setting in the original profile.</Text>}
    {state.status!=='unsupported' && (state.recovery||state.error) &&
      <Button secondary title={t(state.recovery?'Restore light preference':'Refresh')} icon="refresh-outline"
        onPress={()=>void (state.recovery?hardware.restore():hardware.refresh()).catch(()=>{})}/>}
  </View>;
}

export default function ShfwRideControls({vehicleId}:{vehicleId:string}) {
  const p=usePalette(),s=useBluetoothVehicle(vehicleId);
  const {hardware,state,local}=useShfw(vehicleId);
  const unplugged=s.fields.charging?.value!==true;
  const select=useCallback((number:ProfileNumber)=>{
    if (hardware && unplugged) void hardware.selectProfile(number).catch(()=>{});
  },[hardware,unplugged]);
  if (!hardware || !state || state.status==='unsupported') return null;
  const {active,busy}=state;
  const usable=state.status==='ready' && !state.recovery;
  const labels=local.preferences.labels;
  return <View style={[styles.card,{backgroundColor:p.card}]}>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
      <Ionicons name="options-outline" size={18} color={p.accent}/>
      <Text style={{color:p.text,fontSize:16,fontWeight:'700',flex:1}} translate={false}>
        {usable && active?'SHFW · '+profileTitle(active,labels[active-1]):t('Scooter controls')}
      </Text>
    </View>
    {state.verifiedLayout && active && <>
      {!usable&&<Text style={{color:p.muted,fontSize:13}}>{t('Last confirmed profile')+' · '+profileTitle(active,labels[active-1])}</Text>}
      <ShfwProfilePicker label={t(usable?'Active profile':'Last confirmed profile')} value={active} labels={labels} onSelect={select} disabled={!usable||!unplugged||!!busy}/>
      <Text style={{color:p.muted,fontSize:13}}>{unplugged?'Switching profiles can also change riding mode.':'Unplug the scooter before using these controls.'}</Text>
      <Button title={t('Turn on both lights')} icon="bulb-outline" secondary
        disabled={!usable||!!busy||!unplugged} onPress={()=>void requestRideLights(vehicleId,hardware).catch(()=>{})}/>
      {!state.lightResult && <Text style={{color:p.muted,fontSize:13}}>Check both lights. Velunivo can’t verify them. Use the power button to turn them off.</Text>}
    </>}
    {(busy||state.error||state.lightResult||state.recovery) && <ShfwStatus hardware={hardware} state={state}/>}
  </View>;
}

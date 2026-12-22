// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useState} from 'react';
import {router} from 'expo-router';
import {View} from 'react-native';
import {bluetoothBridge} from '../bluetooth/service';
import {useBluetoothVehicle} from '../bluetooth/react';
import {canRequestLock,lockReading,LOCK_SPEED_HINT,LOCK_STATE_TTL,speedExpiry} from '../bluetooth/plugins/m365ControlPolicy';
import {Button,IconButton,usePalette} from './ui';
import Text from './LocalizedText';
import {t} from '../i18n/core';

export default function VehicleLockControls({vehicleId,inset=false}:{vehicleId:string;inset?:boolean}){
  const s=useBluetoothVehicle(vehicleId);
  if(s.vehicleId!==vehicleId||s.state!=='connected'||s.simulated||!s.capabilities?.commands.includes('lock'))return null;
  return <ConnectedControls key={vehicleId+':'+s.connectedAt} vehicleId={vehicleId} s={s} inset={inset}/>;
}
function ConnectedControls({vehicleId,inset,s}:{vehicleId:string;inset:boolean;s:ReturnType<typeof useBluetoothVehicle>}){
  const p=usePalette();
  const [busy,setBusy]=useState<boolean>(),[error,setError]=useState('');
  const [clock,setClock]=useState(Date.now);
  // Advance on newly delivered observations and at the next expiry.
  const now=Math.max(clock,s.fields.speed?.timestamp??0,s.extensions.locked?.timestamp??0);
  const locked=lockReading(s,now);
  const expiry=Math.min(...[speedExpiry(s),(s.extensions.locked?.timestamp??0)+LOCK_STATE_TTL]
    .filter((at):at is number=>at!==undefined&&at>=now));
  useEffect(()=>{
    if(!Number.isFinite(expiry))return;
    const timer=setTimeout(()=>setClock(Date.now()),Math.max(1,expiry-Date.now()+1));
    return ()=>clearTimeout(timer);
  },[expiry]);
  const actions=locked===undefined?[true,false]:[!locked];
  const slowDown=s.controlLimits!==null&&actions.every(value=>!canRequestLock(s,value,now));
  async function command(value:boolean){
    setBusy(value);setError('');
    try{await bluetoothBridge.setLocked(vehicleId,value);}
    catch(e){setError(e instanceof Error?e.message:'Vehicle lock state could not be verified.');}
    finally{setBusy(undefined);}
  }
  return <View style={{gap:8,...(inset?{paddingHorizontal:16,paddingBottom:8}:{})}}>
    <View style={{flexDirection:'row',gap:8}}>
      {actions.map(value=><View key={String(value)} style={{flex:1}}>
        <Button title={t(value?'Lock vehicle':'Unlock vehicle')} secondary
          icon={value?'lock-closed-outline':'lock-open-outline'}
          disabled={busy!==undefined||!canRequestLock(s,value,now)} loading={busy===value} onPress={()=>void command(value)}/>
      </View>)}
      <IconButton label={t('Scooter controls')} icon="options-outline" onPress={()=>router.push(`/scooter/${vehicleId}/controls`)}/>
    </View>
    {slowDown&&!error&&<Text style={{color:p.muted,fontSize:12}}>{LOCK_SPEED_HINT}</Text>}
    {!!error&&<Text accessibilityRole="alert" style={{color:p.muted,fontSize:12}}>{error}</Text>}
  </View>;
}

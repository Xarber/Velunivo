// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useState} from 'react';
import {Modal,Platform,ScrollView,Switch,View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {lockedCredentialAccessEnabled,setLockedCredentialAccess} from '../bluetooth/persistence';
import Text from './LocalizedText';
import {refreshAccountSync} from './AccountSyncWorker';
import {Button,usePalette} from './ui';
import {t} from '../i18n/core';
import {useReducedMotion} from './WebMotion';
// Both Settings entry points reflect completed changes to the same device preference.
const observers=new Set<(enabled:boolean)=>void>();
export default function LockedCredentialSettings(){
 const reduced=useReducedMotion(),p=usePalette(),danger=p.dark?'#FF8080':'#B52B30',[enabled,setEnabled]=useState(false),[confirm,setConfirm]=useState(false),[remaining,setRemaining]=useState(3),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(Platform.OS!=='ios')return;
  let active=true,changed=false;
  const receive=(value:boolean)=>{changed=true;setEnabled(value);};
  observers.add(receive);
  void lockedCredentialAccessEnabled().then(value=>{if(active&&!changed)setEnabled(value);})
    .catch(()=>{if(active&&!changed)setError('Could not update credential protection. Unlock your phone and try again.');});
  return ()=>{active=false;observers.delete(receive);};
 },[]);
 useEffect(()=>{if(!confirm)return;const start=Date.now();const timer=setInterval(()=>setRemaining(Math.max(0,3-Math.floor((Date.now()-start)/1000))),100);return()=>clearInterval(timer);},[confirm]);
 const enableLabel=remaining?t('Enable in {seconds}s').replace('{seconds}',String(remaining)):t('Enable reduced protection');
 if(Platform.OS!=='ios')return null;
 async function change(value:boolean){setBusy(true);setError('');try{await setLockedCredentialAccess(value);observers.forEach(receive=>receive(value));setConfirm(false);refreshAccountSync();}catch{setError('Could not update credential protection. Unlock your phone and try again.');}finally{setBusy(false);}}
 return <View style={{gap:8}}><View style={{flexDirection:'row',alignItems:'center',gap:12}}><Ionicons name="warning" size={22} color={danger}/><Text style={{flex:1,color:p.text}}>Allow scooter credentials while locked</Text><Switch accessibilityLabel={t('Allow scooter credentials while locked')} disabled={busy} value={enabled} onValueChange={value=>{if(value){setRemaining(3);setConfirm(true);}else void change(false);}}/></View>{enabled&&<Text style={{color:danger,fontSize:12}}>Reduced protection. File backups include scooter keys. X-Center ID can also sync them when Vehicles sync is on.</Text>}{!!error&&<Text style={{color:danger}}>{error}</Text>}<Modal visible={confirm} transparent animationType={reduced?'none':'fade'} supportedOrientations={['portrait','landscape-left','landscape-right']} onRequestClose={()=>{if(!busy)setConfirm(false);}}><View style={{flex:1,backgroundColor:'#0009',justifyContent:'center',padding:24}}><ScrollView accessibilityViewIsModal style={{maxHeight:'90%',backgroundColor:p.card,borderRadius:22,maxWidth:520,alignSelf:'center',width:'100%'}} contentContainerStyle={{padding:24,gap:16}}><Ionicons name="warning" size={32} color={danger}/><Text style={{color:danger,fontWeight:'700',fontSize:20}}>Reduced credential protection</Text><Text style={{color:p.text}}>Scooter secrets remain encrypted, but the app can read them while locked after the first unlock following a restart. This reduces protection if your phone is compromised. New file backups include unencrypted pairing keys. With Vehicles sync enabled, X-Center ID also saves a private copy unless you turn key sync off in App data. Anyone with the keys may control the scooter. Turning this off stops future transfers. Existing backups and account copies remain. This does not guarantee an iOS wake.</Text><Button title={enableLabel} icon="warning-outline" disabled={remaining>0||busy} onPress={()=>void change(true)}/><Button secondary title="Cancel" disabled={busy} onPress={()=>setConfirm(false)}/></ScrollView></View></Modal></View>;
}

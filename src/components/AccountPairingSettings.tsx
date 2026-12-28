// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useEffect,useState} from 'react';
import {Alert,Platform,Switch,View} from 'react-native';
import {lockedCredentialAccessEnabled} from '../bluetooth/persistence';
import {accountPairingPreference,removeCloudPairings,setAccountPairingPreference} from '../services/accountPairings';
import type {AccountStatus} from '../services/accountSync';
import {t} from '../i18n/core';
import {refreshAccountSync} from './AccountSyncWorker';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import {usePalette,styles} from './ui';

export default function AccountPairingSettings({status,vehicles}:{status:AccountStatus;vehicles:boolean}){
  const p=usePalette();
  const account=status.account;
  const [option,setOption]=useState<{permitted:boolean;on:boolean}>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    if(Platform.OS!=='ios'||!account)return;
    let live=true;
    void Promise.all([lockedCredentialAccessEnabled(),accountPairingPreference(account)]).then(
      ([permitted,on])=>{if(live)setOption({permitted,on});},
      ()=>{if(live)setMessage('Unlock your device to check credential access.');});
    return ()=>{live=false;};
  },[account]);
  if(Platform.OS!=='ios'||!account||!status.portableSync)return null;
  const active=!!option?.permitted&&vehicles;
  async function change(on:boolean,remove=false){
    if(!account||!option)return;
    setBusy(true);setMessage('');
    try{
      if(remove)await removeCloudPairings(status);
      else await setAccountPairingPreference(account,on);
      setOption({...option,on});refreshAccountSync();
      if(remove)setMessage('Account copy removed. Local pairings are unchanged.');
    }catch{
      if(remove)setOption({...option,on:false});
      setMessage('Could not update account pairing data. Please try again.');
    }finally{setBusy(false);}
  }
  function remove(){
    Alert.alert(t('Remove account pairing keys?'),t('This stops key sync here and removes the account copy. Other devices with key sync enabled can upload their keys again.'),[
      {text:t('Cancel'),style:'cancel'},{text:t('Remove'),style:'destructive',onPress:()=>void change(false,true)},
    ]);
  }
  return <View style={[styles.card,{backgroundColor:p.card,gap:6}]}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12,minHeight:44}}>
      <Ionicons name="key-outline" size={20} color={p.accent}/>
      <Text style={{flex:1,color:p.text}}>Scooter pairing keys</Text>
      <Switch accessibilityLabel={t('Scooter pairing keys')} disabled={busy||!active}
        value={active&&!!option?.on} onValueChange={on=>void change(on)}/>
    </View>
    <Text style={{color:p.muted}}>{active?'Keys sync privately through Velunivo’s account service. Devices with these keys may control your scooter.':'Requires Vehicles sync and “Allow scooter credentials while locked” on this device. Turning either off stops future transfers.'}</Text>
    {option&&<PressMotion accessibilityRole="button" disabled={busy} onPress={remove}
      style={{minHeight:44,justifyContent:'center'}}>
      <Text style={{color:p.dark?'#FF8585':'#AA2727',fontWeight:'600'}}>Remove account pairing keys</Text>
    </PressMotion>}
    {!!message&&<Text accessibilityLiveRegion="polite" style={{color:p.text}}>{message}</Text>}
  </View>;
}

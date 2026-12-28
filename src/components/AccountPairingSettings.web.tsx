// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useEffect,useState} from 'react';
import {Switch,View} from 'react-native';
import {browserKeyAvailable} from '../bluetooth/browserKeyVault';
import {t} from '../i18n/core';
import {accountPairingPreference,removeCloudPairings,setAccountPairingPreference} from '../services/accountPairings';
import {accountRequest,startAccountSignIn} from '../services/accountSession';
import type {AccountStatus} from '../services/accountSync';
import {refreshAccountSync} from './AccountSyncWorker';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import {Button,styles,usePalette} from './ui';

export default function AccountPairingSettings({status,vehicles}:{status:AccountStatus;vehicles:boolean}){
  const p=usePalette(),danger=p.dark?'#FF938E':'#AB2825';
  const {account,binding}=status;
  const [capable,setCapable]=useState<boolean>();
  const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false);
  const [step,setStep]=useState<'allow'|'remove'|null>(null),[seconds,setSeconds]=useState(3);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    if(!account)return;
    let live=true;
    void Promise.all([browserKeyAvailable(),accountPairingPreference(account)]).then(([available,on])=>{
      if(!live)return;
      setCapable(available&&typeof status.webPairingAccess==='boolean');
      setEnabled(status.webPairingAccess===true&&on);
    }).catch(()=>{if(live)setCapable(false);});
    return ()=>{live=false;};
  },[account,binding,status.webPairingAccess]);
  useEffect(()=>{
    if(step!=='allow'||seconds<=0)return;
    const timer=setTimeout(()=>setSeconds(n=>n-1),1000);
    return ()=>clearTimeout(timer);
  },[seconds,step]);
  if(!account||!binding||!status.portableSync)return null;
  const ready=!!capable&&vehicles;
  async function change(action:'allow'|'remove'|'disable'){
    if(!account||!binding||busy)return;
    setBusy(true);setMessage('');
    try{
      if(action==='allow'){
        if(!ready||seconds>0||!await browserKeyAvailable())return;
        await setAccountPairingPreference(account,true);
        await startAccountSignIn(()=>{},false,status.canTrack===true,binding);
        return;
      }
      if(action==='remove')await removeCloudPairings(status);
      else await setAccountPairingPreference(account,false);
      setEnabled(false);setStep(null);
      await accountRequest('pairings/disable',{method:'POST',headers:{'X-Sync-Binding':binding}});
      refreshAccountSync();
      if(action==='remove')setMessage('Account copy removed. Local pairings are unchanged.');
    }catch{
      if(action==='allow')await setAccountPairingPreference(account,false).catch(()=>{});
      setMessage('Could not update pairing access. Check your connection and try again.');
    }finally{setBusy(false);}
  }
  return <View style={[styles.card,{backgroundColor:p.card,gap:8}]}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12,minHeight:44}}>
      <Ionicons name="key-outline" size={20} color={p.accent}/>
      <Text style={{flex:1,color:p.text,fontWeight:'700'}}>Scooter pairing keys</Text>
      <Switch accessibilityLabel={t('Scooter pairing keys')} disabled={busy||(!ready&&!enabled)}
        value={enabled} onValueChange={on=>{
          setMessage('');
          if(on){setSeconds(3);setStep('allow');}
          else void change('disable');
        }}/>
    </View>
    <Text style={{color:p.muted,lineHeight:20}}>{capable===false?'Private key storage is unavailable in this browser.'
      :!vehicles?'Enable Vehicles sync first.'
      :enabled?'After syncing, choose your scooter in Bluetooth within 2½ minutes. Local pairings stay on this browser when you sign out.'
      :'Approve this browser in X-Center ID to sync pairing keys. Ordinary web backups exclude them.'}</Text>
    {enabled&&!('bluetooth' in navigator)&&<Text style={{color:p.muted}}>This browser cannot connect to Bluetooth devices.</Text>}
    {enabled&&!step&&<PressMotion accessibilityRole="button" disabled={busy} onPress={()=>setStep('remove')}
      style={{minHeight:44,justifyContent:'center'}}>
      <Text style={{color:danger,fontWeight:'600'}}>Remove account pairing keys</Text>
    </PressMotion>}
    {step&&<View style={{gap:10}}>
      <View accessibilityRole="alert" style={{flexDirection:'row',gap:10,alignItems:'flex-start'}}>
        <Ionicons name="warning" size={22} color={danger}/>
        <Text style={{color:danger,flex:1,lineHeight:21,fontWeight:'600'}}>{step==='allow'
          ?'Only use a private browser. People or scripts with access to this browser may be able to control your scooter. Signing out stops sync but keeps local pairings.'
          :'This stops key sync here and removes the account copy. Other devices with key sync enabled can upload their keys again.'}</Text>
      </View>
      <Button title={step==='remove'?t('Remove'):seconds?t('Enable in {seconds}s').replace('{seconds}',String(seconds)):t('Continue with X-Center ID')}
        loading={busy} disabled={busy||step==='allow'&&(seconds>0||!ready)} icon={step==='allow'?'key-outline':'trash-outline'} onPress={()=>void change(step)}/>
      <Button secondary title={t('Cancel')} icon="close" disabled={busy} onPress={()=>setStep(null)}/>
    </View>}
    {!!message&&<Text accessibilityLiveRegion="polite" style={{color:p.text}}>{message}</Text>}
  </View>;
}

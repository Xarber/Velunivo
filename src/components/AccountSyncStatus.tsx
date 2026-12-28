// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useState,useSyncExternalStore} from 'react';
import {View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {accountSyncState,lastSyncReceipt,runAccountSync,subscribeAccountSync} from '../services/accountSyncRun';
import type {SyncReceipt} from '../core/syncReceipt';
import IncompleteRideReview from './IncompleteRideReview';
import {useRideChrome} from '../services/rideLock';
import {t} from '../i18n/core';
import {syncFailureMessage} from '../core/accountSyncStatus';
import {categoryPresentation,operationLabel} from './accountSyncPresentation';
import Text from './LocalizedText';
import {Button,styles,usePalette} from './ui';

export default function AccountSyncStatus({account}:{account:string}){
  const p=usePalette();
  const {active}=useRideChrome();
  const state=useSyncExternalStore(subscribeAccountSync,accountSyncState,accountSyncState);
  const [receipt,setReceipt]=useState<{account:string;value?:SyncReceipt}>();
  const own=state.account===account;
  const success=own?state.last:undefined;
  useEffect(()=>{
    let live=true;
    void lastSyncReceipt(account).then(value=>{if(live)setReceipt({account,value});}).catch(()=>{});
    return ()=>{live=false;};
  },[account,success]);
  const last=receipt?.account===account?receipt.value:undefined;
  const date=success??last?.last;
  const skipped=success?state.skipped:last?.skipped;
  const syncing=own&&state.running;
  const failure=own&&!active&&state.error&&!['disabled','423','401'].includes(state.error)?state.error:undefined;
  const section=own&&state.category?categoryPresentation(state.category):undefined;
  const context=failure&&section?[section[0],state.at===undefined?'':state.at+'%'].filter(Boolean).join(' · '):'';
  const label=active?t('Sync resumes after the ride.'):own&&state.error==='disabled'?t('Choose at least one category to sync.'):
    own&&state.error==='401'?t('Sign in again to sync.'):syncing?operationLabel(state):date?t(skipped?'Last sync with skipped rides':'Last successful sync')+' · '+new Date(date).toLocaleString():t('No successful sync on this device yet.');
  return <View style={[styles.card,{backgroundColor:p.card,gap:12}]}>
    <View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
      <Ionicons name={syncing?(section?.[1]??'sync-outline'):date?(skipped?'alert-circle-outline':'cloud-done-outline'):'cloud-outline'} size={22} color={p.accent}/>
      <Text accessibilityLiveRegion="polite" translate={false} style={{color:p.text,flex:1}}>{label}</Text>
    </View>
    {!!skipped&&!syncing&&!active&&<Text translate={false} style={{color:p.text}}>
      {t('Incomplete rides kept on this device')+' · '+skipped}
    </Text>}
    {!!failure&&<View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
      <Ionicons name="alert-circle-outline" size={22} color={p.text}/>
      <Text accessibilityLiveRegion="polite" translate={false} style={{color:p.text,flex:1}}>
        {context?context+'\n':''}{t(syncFailureMessage(failure))}
      </Text>
    </View>}
    <Button title={state.running?own&&state.progress!==undefined?t('Syncing…')+' '+Math.round(state.progress*100)+'%':'Syncing…':'Sync now'} icon="sync-outline" loading={state.running}
      progress={own?state.progress:undefined} disabled={active} onPress={()=>void runAccountSync(account)}/>
    {!active&&<IncompleteRideReview key={JSON.stringify([account,state.running,date])} syncing={state.running}/>}
  </View>;
}

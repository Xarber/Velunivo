// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useState,useSyncExternalStore} from 'react';
import {View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountSyncState,lastAccountSync,runAccountSync,subscribeAccountSync} from '../services/accountSyncRun';
import {useRideChrome} from '../services/rideLock';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {Button,styles,usePalette} from './ui';

export default function AccountSyncStatus({account}:{account:string}){
  const p=usePalette();
  const {active}=useRideChrome();
  const state=useSyncExternalStore(subscribeAccountSync,accountSyncState,accountSyncState);
  const [last,setLast]=useState<number>();
  const own=state.account===account;
  const success=own?state.last:undefined;
  useEffect(()=>{
    let live=true;
    void lastAccountSync(account).then(value=>{if(live)setLast(value);}).catch(()=>{});
    return ()=>{live=false;};
  },[account,success]);
  const date=success??last;
  const label=active?t('Sync resumes after the ride.'):own&&state.error==='disabled'?t('Choose at least one category to sync.'):
    own&&state.error==='401'?t('Sign in again to sync.'):date?t('Last successful sync')+' · '+new Date(date).toLocaleString():t('No successful sync on this device yet.');
  return <View style={[styles.card,{backgroundColor:p.card,gap:12}]}>
    <View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
      <Ionicons name="cloud-done-outline" size={22} color={p.accent}/>
      <Text accessibilityLiveRegion="polite" translate={false} style={{color:p.text,flex:1}}>{label}</Text>
    </View>
    <Button title={state.running?own&&state.progress!==undefined?t('Syncing…')+' '+Math.round(state.progress*100)+'%':'Syncing…':'Sync now'} icon="sync-outline" loading={state.running}
      progress={own?state.progress:undefined} disabled={active} onPress={()=>void runAccountSync(account)}/>
  </View>;
}

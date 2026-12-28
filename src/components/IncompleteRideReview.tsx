// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import type {IncompleteRide} from '../core/incompleteRides';
import {formatBytes} from '../core/storageUsage';
import {t} from '../i18n/core';
import {reviewIncompleteRides,removeLocalFragments} from '../services/incompleteRides';
import Text from './LocalizedText';
import MotionView from './MotionView';
import PressMotion from './PressMotion';
import {motionProps} from './WebMotion';
import {Button,IconButton,usePalette} from './ui';

const reasons={
  summary:'Missing ride details',missing:'Missing route sections',
  truncated:'Missing GPS samples',unreadable:'Unreadable route data',
};
export default function IncompleteRideReview({syncing}:{syncing:boolean}){
  const p=usePalette();
  const [items,setItems]=useState<IncompleteRide[]>();
  const [progress,setProgress]=useState<number>();
  const [selected,select]=useState<IncompleteRide>();
  const [removing,setRemoving]=useState(false);
  const [error,setError]=useState(false);
  // The account owner remounts this view on any sync or receipt change.
  const scan=useRef<AbortController|null>(null);
  useEffect(()=>()=>{scan.current?.abort();},[]);
  const busy=syncing||removing||progress!==undefined;
  async function review(){
    if(busy)return;
    select(undefined);setError(false);
    if(items){setItems(undefined);return;}
    if(scan.current)return;
    const controller=new AbortController();
    scan.current=controller;
    setProgress(0);
    try{
      const data=await reviewIncompleteRides(setProgress,controller.signal);
      if(!controller.signal.aborted)setItems(data);
    }catch{if(!controller.signal.aborted)setError(true);}
    finally{
      scan.current=null;
      if(!controller.signal.aborted)setProgress(undefined);
    }
  }
  async function remove(item:IncompleteRide){
    if(item!==selected||busy)return;
    setRemoving(true);setError(false);
    try{
      await removeLocalFragments(item);
      setItems(rows=>rows?.filter(row=>row!==item));
    }catch{setItems(undefined);setError(true);}
    finally{setRemoving(false);select(undefined);}
  }
  const danger=p.dark?'#FF9289':'#B1251C';
  return <View style={{gap:10}}>
    {progress===undefined?<PressMotion {...motionProps('button')} accessibilityRole="button"
      accessibilityState={{expanded:!!items,disabled:busy}} disabled={busy} onPress={()=>void review()}
      style={{minHeight:44,flexDirection:'row',gap:10,alignItems:'center'}}>
      <Ionicons name="folder-open-outline" size={20} color={p.muted}/>
      <Text style={{flex:1,fontWeight:'600',color:p.text}}>Review incomplete rides</Text>
      <Ionicons name={items?'chevron-up':'chevron-down'} size={18} color={p.muted}/>
    </PressMotion>:<Button title={t('Checking recordings')+' · '+Math.round(progress*100)+'%'} loading icon="search-outline" secondary progress={progress} onPress={()=>{}}/>}
    {error&&<Text accessibilityRole="alert" style={{color:danger}}>Could not verify the recordings. Review them again.</Text>}
    {items&&<MotionView style={{gap:12}}>
      <Text translate={false} accessibilityLiveRegion="polite" style={{color:p.muted}}>
        {items.length?t('Local fragments')+' · '+items.length+' · '+formatBytes(items.reduce((sum,r)=>sum+r.bytes,0)):t('No incomplete files to remove.')}
      </Text>
      {items.map(item=><View key={item.id} style={{gap:8,backgroundColor:p.bg,padding:12,borderRadius:16}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
          <View style={{flex:1,gap:4}}>
            <Text translate={false} style={{color:p.text,fontWeight:'700'}}>{item.name||t('Incomplete recording')}</Text>
            {item.startedAt!==undefined&&<Text translate={false} style={{color:p.muted}}>{new Date(item.startedAt).toLocaleString()}</Text>}
            <Text translate={false} style={{color:p.muted}}>{t(reasons[item.reason])+' · '+formatBytes(item.bytes)}</Text>
          </View>
          {selected!==item&&<IconButton icon="trash-outline" label={t('Remove from this device')+' · '+(item.name||t('Incomplete recording'))} disabled={busy} onPress={()=>select(item)}/>}
        </View>
        {selected===item&&<MotionView style={{gap:8}}>
          <Text style={{color:p.text}}>This permanently removes the local fragments. Copies on other devices and in X-Center ID stay intact.</Text>
          <PressMotion {...motionProps('button')} accessibilityRole="button" disabled={busy} onPress={()=>void remove(item)}
            style={{minHeight:44,justifyContent:'center',alignItems:'center'}}>
            <Text style={{fontWeight:'700',color:danger}}>{removing?t('Removing…'):t('Remove from this device')}</Text>
          </PressMotion>
          <Button title="Cancel" secondary disabled={busy} icon="close" onPress={()=>select(undefined)}/>
        </MotionView>}
      </View>)}
    </MotionView>}
  </View>;
}

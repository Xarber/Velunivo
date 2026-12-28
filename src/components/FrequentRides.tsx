import React,{useEffect,useMemo,useState} from 'react';
import {View,Pressable} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {Fix} from '../core/types';
import {frequentRides,FrequentRide} from '../core/frequentRides';
import {useCompletedRides} from '../services/store';
import {usePalette} from './ui';
import Text from './LocalizedText';
import {t} from '../i18n/core';
export default function FrequentRides({fix,onSelect}:{fix:Fix|null;onSelect:(ride:FrequentRide)=>void}){
 const p=usePalette(),rides=useCompletedRides(),[now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(timer);},[]);
 const suggestions=useMemo(()=>frequentRides(rides,fix,now),[rides,fix,now]);
 if(!suggestions.length)return null;
 return <View style={{gap:8,padding:16,backgroundColor:p.card,borderRadius:18}}><Text style={{color:p.text,fontWeight:'700'}}>Frequent rides</Text>{suggestions.map(r=><Pressable key={r.lastAt} accessibilityRole="button" accessibilityLabel={t('Plan a ride')+' · '+r.endLabel} onPress={()=>onSelect(r)} style={{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:10,minHeight:44}}><Ionicons name="repeat-outline" size={22} color={p.accent}/><Text translate={false} numberOfLines={1} style={{color:p.text,flex:1}}>{r.endLabel}</Text><Ionicons name="chevron-forward" size={18} color={p.muted}/></Pressable>)}</View>;
}

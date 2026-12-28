// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {router,useIsFocused} from 'expo-router';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {areaChallenge,completedChallenges,neighbourhoodXP,localDay,type AreaChallenge} from '../core/explorationChallenges';
import type {ExplorationProgress} from '../core/explorationProgress';
import {validScratchCoordinate,type ScratchIndex} from '../core/scratchMap';
import {t} from '../i18n/core';
import {reverseAreaName} from '../services/api';
import {persistExplorationProgress} from '../services/explorationProgress';
import {useLocation} from '../services/useLocation';
import {useStore} from '../services/store';
import Text from './LocalizedText';
import ProgressTrack from './ProgressTrack';
import {styles,usePalette,Button} from './ui';

const key='exploration-daily-area-v1';

function Challenge({icon,title,xp,done,children}:{
  icon:keyof typeof Ionicons.glyphMap;title:string;xp:number;done:boolean;children:React.ReactNode;
}){
  const p=usePalette();
  return <View style={[styles.card,{backgroundColor:p.card}]}>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
      <Ionicons aria-hidden name={done?'checkmark-circle':icon} color={p.accent} size={23}/>
      <Text style={{flex:1,fontSize:17,fontWeight:'600',color:p.text}}>{title}</Text>
      <Text translate={false} style={{color:p.accent,fontWeight:'600'}}>{xp} XP</Text>
    </View>
    {children}
    {done&&<Text style={{color:p.text}}>Completed</Text>}
  </View>;
}

export default function ExplorationChallenges({index,progress,onEarned}:{
  index:ScratchIndex;progress:ExplorationProgress;onEarned:(p:ExplorationProgress)=>void;
}){
  const p=usePalette(),{requestJourney}=useStore(),focused=useIsFocused();
  const [area,setArea]=useState<AreaChallenge|null>(null);
  const [ready,setReady]=useState(false),[error,setError]=useState(false);
  const preparing=useRef(false);
  const [now]=useState(()=>Date.now());
  const location=useLocation(focused&&ready&&!area&&!error);

  useEffect(()=>{
    let alive=true;
    void AsyncStorage.getItem(key).then(raw=>{
      if(!alive)return;
      const old=JSON.parse(raw||'null');
      if(old?.day===localDay(now)&&validScratchCoordinate(old.coordinate)&&typeof old.name==='string')setArea(old);
      setReady(true);
    }).catch(()=>{if(alive)setError(true);});
    return ()=>{alive=false;};
  },[now]);

  useEffect(()=>{
    if(!focused||preparing.current||!ready||area||!location.fix||location.fix.accuracy>75)return;
    const target=areaChallenge(location.fix.coordinate,index,now);
    if(!target)return;
    preparing.current=true;
    void AsyncStorage.setItem(key,JSON.stringify(target)).then(async()=>{
      setArea(target);
      const [lon,lat]=target.coordinate;
      const name=await reverseAreaName([lon-.003,lat-.003,lon+.003,lat+.003]).catch(()=>'');
      if(!name||localDay(Date.now())!==target.day)return;
      const named={...target,name};
      setArea(named);
      await AsyncStorage.setItem(key,JSON.stringify(named));
    }).catch(()=>setError(true));
  },[focused,ready,area,location.fix,index,now]);

  const daily=useMemo(()=>completedChallenges(index,area,now),[index,area,now]);
  useEffect(()=>{
    if(!Object.keys(daily.earned).some(id=>!progress.quests?.[id]))return;
    const updated={...progress,quests:{...progress.quests,...daily.earned}};
    onEarned(updated);
    void persistExplorationProgress(updated).catch(()=>setError(true));
  },[daily.earned,progress,onEarned]);

  return <>
    <Challenge icon="layers-outline" title="Daily discovery" xp={daily.quest.xp} done={!!progress.quests?.[daily.quest.id]}>
      <View style={{gap:8}}>
        <Text style={{color:p.muted}}>{daily.count} / {daily.quest.goal} {t('new tiles')}</Text>
        <ProgressTrack label={t('Daily discovery')} ratio={daily.count/daily.quest.goal} thin/>
      </View>
    </Challenge>
    {area&&<Challenge icon="location-outline" title="Today’s neighbourhood" xp={neighbourhoodXP(area.distanceMeters)}
      done={!!progress.quests?.['area:'+area.day]}>
      <Text translate={false} numberOfLines={2} style={{color:p.muted}}>{area.name||t('Nearby unexplored area')}</Text>
      {!progress.quests?.['area:'+area.day]&&<Button title={t('Plan a ride')} secondary icon="navigate-outline" onPress={()=>{
        requestJourney({start:[0,0],startCurrent:true,end:area.coordinate,startLabel:'Current location',
          endLabel:area.name||t('Nearby unexplored area'),requestedAt:Date.now()});
        router.navigate('/');
      }}/>}
    </Challenge>}
    {error&&<Text accessibilityRole="alert" style={{color:p.text}}>Challenge data is unavailable.</Text>}
  </>;
}

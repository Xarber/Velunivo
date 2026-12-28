// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import {router,useFocusEffect} from 'expo-router';
import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {ActivityIndicator,StyleSheet,View} from 'react-native';
import {achievementGroups,emptyExplorationProgress,explorationAchievements,
  explorationProgress,mergeProgressChange} from '../core/explorationProgress';
import {t} from '../i18n/core';
import {loadExplorationProgress,persistExplorationProgress} from '../services/explorationProgress';
import {useScratchIndex} from '../services/scratchMap';
import {useStore} from '../services/store';
import {useRideSummaries} from '../services/useCollection';
import ExplorationChallenges from './ExplorationChallenges';
import {InlineAction} from './InsetRows';
import Text from './LocalizedText';
import MotionView from './MotionView';
import ProgressTrack from './ProgressTrack';
import {Button,styles,usePalette} from './ui';

type Progress=ReturnType<typeof explorationProgress>;

function Achievements({progress}:{progress:Progress}){
  const p=usePalette(),{navigationOptions:n}=useStore();
  const [expanded,setExpanded]=useState(false);
  const {pending,complete}=useMemo(()=>achievementGroups(progress),[progress]);
  function row(a:typeof explorationAchievements[number],i:number,earned:boolean){
    const divisor=a.kind==='km'&&n.unit==='mi'?1.609344:1;
    const format=(value:number)=>(value/divisor).toFixed(a.kind==='km'?1:0);
    const unit=t(a.kind==='km'?n.unit:a.kind==='rides'?'rides':'tiles');
    const current=Math.min(progress.values[a.kind],a.goal);
    const goal=format(a.goal)+' '+unit;
    return <View key={a.id} style={s.item}>
      {i>0&&<View style={[s.rule,{backgroundColor:p.line}]}/>}
      <View style={[s.symbol,{backgroundColor:p.accent+(p.dark?'1F':'12')}]}>
        <Ionicons aria-hidden name={a.icon} size={21} color={p.accent}/>
      </View>
      <View style={{flex:1,gap:5}}>
        <Text style={{color:p.text,fontSize:16,fontWeight:'600'}}>{a.name}</Text>
        <Text translate={false} style={{color:p.muted,fontSize:14}}>
          {earned?goal:format(current)+' / '+goal}
        </Text>
        {!earned&&current>0&&<ProgressTrack thin label={t(a.name)} ratio={current/a.goal}/>}
      </View>
      {earned&&<Ionicons name="checkmark-circle" size={22} accessibilityLabel={t('Completed')} color={p.accent}/>}
    </View>;
  }
  return <View style={{gap:10}}>
    <View style={s.labels}>
      <Text accessibilityRole="header" style={[s.heading,{color:p.text}]}>Achievements</Text>
      <Text translate={false} style={{fontWeight:'600',color:p.muted}}>{complete.length} / {explorationAchievements.length}</Text>
    </View>
    {complete.length>0&&<View style={{backgroundColor:p.card,borderRadius:19,paddingHorizontal:14}}>
      {!!pending.length&&<InlineAction title="Completed" icon="checkmark-done-outline" expanded={expanded} onPress={()=>setExpanded(v=>!v)}/>}
      {(expanded||!pending.length)&&<MotionView>{complete.map((a,i)=>row(a,i,true))}</MotionView>}
    </View>}
    {!!pending.length&&<View style={{backgroundColor:p.card,borderRadius:19,paddingHorizontal:14}}>
      {pending.map((a,i)=>row(a,i,false))}
    </View>}
    <Text style={{color:p.muted,fontSize:13,lineHeight:19,paddingHorizontal:5}}>Real rides and new GPS tiles earn XP. Levels and achievements stay earned after deleting rides or resetting your scratch map.</Text>
  </View>;
}

export default function ExplorationProfile({details=false}:{details?:boolean}){
  const p=usePalette(),{index,ready,error}=useScratchIndex();
  const {items,loaded,failed}=useRideSummaries();
  const [previous,setPrevious]=useState(emptyExplorationProgress);
  const [state,setState]=useState<'reading'|'ready'|'error'>('reading');
  const [writeFailed,setWriteFailed]=useState(false);
  useFocusEffect(useCallback(()=>{
    let live=true;
    void loadExplorationProgress().then(progress=>{
      if(live){setPrevious(progress);setState('ready');}
    }).catch(()=>{if(live)setState('error');});
    return ()=>{live=false;};
  },[]));
  const progress=useMemo(()=>explorationProgress(index,items,previous),[index,items,previous]);
  const canWrite=state==='ready'&&ready&&!error&&loaded&&!failed;
  useEffect(()=>{
    if(!canWrite||!mergeProgressChange(previous,progress.progress))return;
    let live=true;
    void persistExplorationProgress(progress.progress).then(()=>{if(live)setWriteFailed(false);})
      .catch(()=>{if(live)setWriteFailed(true);});
    return ()=>{live=false;};
  },[canWrite,previous,progress.progress]);

  if(failed||error||state==='error')return <Text style={{color:p.text}} accessibilityRole="alert">Could not read explorer progress.</Text>;
  if(!canWrite)return <ActivityIndicator color={p.accent}/>;
  const level=t('Explorer level')+' '+progress.level;
  return <>
    <View style={[styles.card,{backgroundColor:p.card,gap:14}]}>
      <View style={s.itemHeader}>
        <Ionicons aria-hidden name="compass-outline" color={p.accent} size={32}/>
        <View style={{flex:1,gap:3}}>
          <Text translate={false} accessibilityRole="header" style={[s.heading,{color:p.text}]}>{level}</Text>
          <Text translate={false} style={{color:p.muted}}>{progress.progress.xp} / {progress.nextXP} XP</Text>
        </View>
      </View>
      <ProgressTrack label={level} ratio={progress.levelFraction}/>
      <View style={s.labels}>
        <Text style={{color:p.text,fontWeight:'600'}}>This week</Text>
        <Text style={{color:p.muted}}>{progress.weeklyTiles} / {progress.weeklyGoal} {t('new tiles')}</Text>
      </View>
      {details?<Button title={t('Explorer rewards')} icon="gift-outline" secondary onPress={()=>router.push('/settings/rewards')}/>:
        <Button title={t('Achievements & challenges')} icon="trophy-outline" secondary onPress={()=>router.push('/settings/exploration')}/>}
      {writeFailed&&<Text accessibilityRole="alert" style={{color:p.text}}>Could not save explorer progress.</Text>}
    </View>
    {details&&<>
      <ExplorationChallenges index={index} progress={progress.progress} onEarned={setPrevious}/>
      <Achievements progress={progress}/>
    </>}
  </>;
}

const s=StyleSheet.create({
  heading:{fontSize:19,letterSpacing:-.35,fontWeight:'700'},
  labels:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6,flexWrap:'wrap'},
  itemHeader:{flexDirection:'row',gap:12,alignItems:'center'},
  item:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:14},
  symbol:{width:36,height:36,borderRadius:12,alignItems:'center',justifyContent:'center'},
  rule:{position:'absolute',top:0,start:48,end:0,height:StyleSheet.hairlineWidth},
});

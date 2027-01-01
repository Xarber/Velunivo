// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React, {useState} from 'react';
import {ActivityIndicator, Pressable, StyleSheet, View} from 'react-native';
import Animated from 'react-native-reanimated';
import {estimate, minutes} from '../core/eta';
import {distanceLeft} from '../core/rideView';
import type {Profile, Route} from '../core/types';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import TurnDirection from './TurnDirection';
import {Button, IconButton, usePalette} from './ui';
import {useReducedMotion} from './WebMotion';

type Unit = 'km' | 'mi';

export function RouteTabs({routes, selected, baseId, profile, unit, disabled, onSelect, onBack, onToggle, expanded, short}: {
  routes: Route[]; selected: Route; baseId: string; profile: Profile; unit: Unit; disabled: boolean;
  onSelect(route: Route): void; onBack(): void; onToggle?: () => void; expanded: boolean; short?:boolean;
}) {
  const p = usePalette();
  const reduced = useReducedMotion();
  const choices = routes.some(route => route.id === baseId) ? routes : [selected];
  const index = Math.max(0, choices.findIndex(route => route.id === baseId));
  return <View style={[s.header,short&&{paddingHorizontal:6,paddingTop:0,paddingBottom:5}]}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Clear ride & start new')} onPress={onBack}
      style={({pressed})=>[s.control, {opacity: pressed ? .55 : 1}]}>
      <Ionicons name="arrow-back" size={23} color={p.accent}/>
    </Pressable>
    <View style={[s.track, {backgroundColor:p.line}]}>
      <View accessibilityRole="tablist" style={s.row}>
        <Animated.View pointerEvents="none" style={[s.pill, {borderColor:p.accent, backgroundColor:p.card,
          width:`${100/choices.length}%`, left:`${100*index/choices.length}%`,
          transitionProperty:'left', transitionDuration:reduced ? 0 : 185, transitionTimingFunction:'ease-out'}]}/>
        {choices.map((route,i)=>{
          const chosen = i === index;
          const candidate = chosen ? selected : route;
          const eta = estimate(candidate, profile);
          const time = minutes(eta.seconds), distance = distanceLeft(eta.meters, unit);
          const color = chosen ? p.accent : p.text;
          return <Pressable key={route.id} accessibilityRole="tab" aria-selected={chosen} accessibilityState={{selected:chosen,disabled}}
            accessibilityLabel={`${t(route.name)}, ${time}, ${distance}`} disabled={disabled}
            onPress={()=>{if(!chosen)onSelect(route);}}
            style={({pressed})=>[s.tab,short&&{minHeight:44,paddingVertical:2,gap:4},{opacity:pressed || (disabled && !chosen) ? .55 : 1}]}>
            <Ionicons name={route.kind==='bike'?'bicycle':route.kind==='car'?'car-outline':'trail-sign-outline'} size={21} color={color} accessible={false}/>
            <View style={{flexShrink:1}}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[s.time,{color}]}>{time}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[s.distance,{color:p.muted}]}>{distance}</Text>
            </View>
          </Pressable>;
        })}
      </View>
    </View>
    {onToggle && <Pressable accessibilityRole="button" accessibilityLabel={t(expanded?'Collapse ride controls':'Expand ride controls')}
      accessibilityState={{expanded}} style={s.control} onPress={onToggle}>
      <Ionicons name={expanded?'chevron-down':'chevron-up'} size={20} color={p.accent}/>
    </Pressable>}
  </View>;
}

export function RouteDirections({steps, unit}: {steps:Route['steps']; unit:Unit}) {
  const [expanded,setExpanded] = useState(false);
  const p = usePalette();
  const reduced = useReducedMotion();
  if (!steps.length) return null;
  return <View style={{backgroundColor:p.card,borderRadius:18}}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded}} aria-expanded={expanded}
      accessibilityLabel={t('Turn-by-turn directions')} onPress={()=>setExpanded(value=>!value)}
      style={({pressed})=>[s.disclosure,{opacity:pressed ? .65 : 1}]}>
      <Ionicons name="git-branch-outline" size={20} color={p.accent}/>
      <Text style={{flex:1,fontWeight:'600',color:p.text}}>Turn-by-turn directions</Text>
      <Animated.View style={{transform:[{rotate:expanded?'180deg':'0deg'}],transitionProperty:'transform',transitionDuration:reduced ? 0 : 155}}>
        <Ionicons name="chevron-down" size={18} color={p.muted}/>
      </Animated.View>
    </Pressable>
    {expanded && steps.map((step,i)=><TurnDirection key={i+'-'+step.index} text={step.text} sign={step.sign} meters={step.distance} unit={unit}/>)}
  </View>;
}

export function RouteActions({ready,exploring,retrying,exploration,start,share,explore,allowExploration=true,short}: {
  short?:boolean;
  ready:boolean; exploring:boolean; retrying:boolean; exploration:boolean; allowExploration?:boolean;
  start():void; share():void; explore(retry?:boolean):void;
}) {
  const p=usePalette();
  return <View style={[s.actions,{borderTopColor:p.line},short&&{paddingHorizontal:10,paddingTop:9,paddingBottom:10,gap:6}]}>
    <View style={{flex:1}}><Button title={t('Start ride')} icon="navigate" disabled={!ready||exploring} onPress={start}/></View>
    <IconButton label={t('Share route')} icon="share-outline" disabled={exploring} onPress={share}/>
    {allowExploration && <Pressable accessibilityRole="button" accessibilityLabel={t('Exploration route')}
      aria-pressed={exploration} accessibilityState={{selected:exploration,disabled:exploring,busy:exploring&&!retrying}}
      disabled={exploring} onPress={()=>explore()}
      style={({pressed})=>[s.control,{backgroundColor:exploration?p.accent:p.line,borderRadius:14,opacity:pressed ? .65 : 1}]}>
      {exploring&&!retrying ? <ActivityIndicator color={p.accent}/> :
        <Ionicons name={exploration?'compass':'compass-outline'} color={exploration?p.bg:p.accent} size={23}/>}
    </Pressable>}
    {allowExploration && exploration && <IconButton label={t('Retry exploration route')} icon="refresh-outline" loading={exploring&&retrying} disabled={exploring} onPress={()=>explore(true)}/>}
  </View>;
}
const s=StyleSheet.create({
  row:{flexDirection:'row'},header:{flexDirection:'row',alignItems:'center',paddingHorizontal:10,paddingTop:4,paddingBottom:10},
  track:{flex:1,borderRadius:18,padding:4},pill:{position:'absolute',top:0,bottom:0,borderRadius:14,borderWidth:1.5},
  tab:{flex:1,minHeight:48,paddingHorizontal:4,paddingVertical:5,flexDirection:'row',gap:7,alignItems:'center',justifyContent:'center'},
  time:{fontSize:15,fontWeight:'700',fontVariant:['tabular-nums']},distance:{fontSize:12,fontWeight:'500',fontVariant:['tabular-nums']},
  control:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  disclosure:{minHeight:50,flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:14,paddingVertical:10},
  actions:{borderTopWidth:StyleSheet.hairlineWidth,paddingHorizontal:18,paddingTop:13,paddingBottom:16,flexDirection:'row',gap:10,alignItems:'center',flexShrink:0},
});

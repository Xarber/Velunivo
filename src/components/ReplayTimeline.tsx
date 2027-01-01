// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {View,StyleSheet,useWindowDimensions} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type {ReplayClock} from '../services/useReplayClock';
import {replayTime} from '../core/playback';
import {t} from '../i18n/core';
import {IconButton,usePalette} from './ui';
import PressMotion from './PressMotion';
import Text from './LocalizedText';
import ReplaySlider from './ReplaySlider';

type Props={clock:ReplayClock;expanded:boolean;toggle():void;title:string;width:number;distance?:string;loading?:boolean;compact:boolean;inlineTime:boolean};
export default function ReplayTimeline({clock,expanded,toggle,title,width,distance,loading,compact,inlineTime}:Props) {
  const {elapsed,playing,duration,rate,send}=clock;
  const p=usePalette(),{fontScale}=useWindowDimensions();
  const disabled=!duration||!!loading;
  const action=t(playing?'Pause':'Replay');
  const short=width<(compact?238:182)||duration<30000;
  const withText=(width-(short?0:104)-(compact?106:0))/fontScale>action.length*9+56;
  const onAccent=p.dark?'#102A28':'#FFFFFF';
  const options=<>
    <PressMotion accessibilityRole="button" accessibilityLabel={t('Playback speed')} accessibilityValue={{text:rate+'×'}}
      onPress={()=>send({type:'rate'})} style={[s.rate,{backgroundColor:p.line}]}>
      <Text translate={false} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4} style={[s.bold,{color:p.text}]}>{rate}×</Text>
    </PressMotion>
    <PressMotion accessibilityRole="button" accessibilityLabel={t(expanded?'Collapse replay':'Expand replay')}
      accessibilityState={{expanded}} aria-expanded={expanded} onPress={toggle} style={s.toggle}>
      <Ionicons name={expanded?'chevron-down':'chevron-up'} size={22} color={p.accent}/>
    </PressMotion>
  </>;
  const stamp=(ms:number,primary=false)=><Text translate={false} numberOfLines={1} adjustsFontSizeToFit
    style={[s.value,inlineTime&&s.inlineStamp,{color:primary?p.text:p.muted}]}>{replayTime(ms)}</Text>;
  return <View style={{gap:2}}>
    {!compact&&<View style={s.row}>
      <View style={s.title}>
        <Text translate={false} numberOfLines={1} accessibilityRole="header" style={[s.name,{color:p.text}]}>{title}</Text>
        {inlineTime&&distance&&<Text translate={false} numberOfLines={1} style={[s.value,{color:p.muted}]}>{distance}</Text>}
      </View>
      {options}
    </View>}
    <View style={s.row}>
      {inlineTime&&stamp(elapsed,true)}
      <View style={s.track}>
        <ReplaySlider elapsed={elapsed} duration={duration} start={()=>send({type:'pause'})} seek={ms=>send({type:'seek',ms})}/>
      </View>
      {inlineTime&&stamp(duration)}
    </View>
    {!inlineTime&&<View style={[s.row,s.times]}>
      {stamp(elapsed,true)}
      {distance&&<Text translate={false} numberOfLines={1} style={[s.value,{color:p.muted}]}>{distance}</Text>}
      {stamp(duration)}
    </View>}
    <View style={[s.row,compact&&s.tight]}>
      {!short&&<IconButton label={t('Back 30 seconds')} icon="play-back-outline" disabled={!elapsed}
        onPress={()=>send({type:'jump',ms:-30000})}/>}
      <PressMotion accessibilityRole="button" accessibilityLabel={action} accessibilityState={{busy:loading,disabled}}
        disabled={disabled} onPress={()=>send({type:'toggle'})} style={[s.play,{backgroundColor:p.accent,opacity:disabled?.5:1}]}>
        <Ionicons name={playing?'pause':'play'} size={21} color={onAccent}/>
        {withText&&<Text translate={false} numberOfLines={1} adjustsFontSizeToFit style={[s.bold,{color:onAccent}]}>{action}</Text>}
      </PressMotion>
      {!short&&<IconButton label={t('Forward 30 seconds')} icon="play-forward-outline" disabled={elapsed>=duration}
        onPress={()=>send({type:'jump',ms:30000})}/>}
      {compact&&options}
    </View>
  </View>;
}
const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:8},
  tight:{gap:4},
  title:{flex:1,minWidth:0,gap:1},
  name:{fontSize:19,fontWeight:'700',letterSpacing:-.35},
  bold:{fontSize:16,fontWeight:'700'},
  value:{fontSize:13,fontVariant:['tabular-nums'],fontWeight:'500',flexShrink:1},
  track:{flex:1,minWidth:0},
  times:{justifyContent:'space-between',marginBottom:8},
  inlineStamp:{maxWidth:'24%',fontSize:12},
  rate:{alignItems:'center',justifyContent:'center',width:46,minHeight:44,borderRadius:14},
  toggle:{alignItems:'center',justifyContent:'center',width:44,minHeight:44},
  play:{flex:1,minWidth:44,minHeight:46,alignItems:'center',justifyContent:'center',borderRadius:15,flexDirection:'row',gap:6},
});

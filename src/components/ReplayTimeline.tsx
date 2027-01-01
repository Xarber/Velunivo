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

type Props={clock:ReplayClock;expanded:boolean;toggle():void;title:string;width:number;distance?:string;loading?:boolean;compact:boolean};
export default function ReplayTimeline({clock,expanded,toggle,title,width,distance,loading,compact}:Props) {
  const {elapsed,playing,duration,rate,send}=clock;
  const p=usePalette(),{fontScale}=useWindowDimensions();
  const disabled=!duration||!!loading;
  const action=t(playing?'Pause':'Replay');
  const short=width<182||duration<30000;
  const withText=(width-(short?0:104)-46)/fontScale>action.length*9+32;
  const onAccent=p.dark?'#102A28':'#FFFFFF';
  return <View style={{gap:2}}>
    <View style={s.row}>
      {compact?<View style={s.clock}>
        <Text translate={false} numberOfLines={1} adjustsFontSizeToFit style={[s.value,s.elapsed,{color:p.text}]}>{replayTime(elapsed)} / {replayTime(duration)}</Text>
        {distance&&<Text translate={false} numberOfLines={1} style={[s.value,{color:p.muted}]}>{distance}</Text>}
      </View>:<Text translate={false} numberOfLines={1} accessibilityRole="header" style={[s.title,{color:p.text}]}>{title}</Text>}
      <PressMotion accessibilityRole="button" accessibilityLabel={t('Playback speed')} accessibilityValue={{text:rate+'×'}}
        onPress={()=>send({type:'rate'})} style={[s.rate,{backgroundColor:p.line}]}>
        <Text translate={false} maxFontSizeMultiplier={1.4} style={[s.bold,{color:p.text}]}>{rate}×</Text>
      </PressMotion>
      <IconButton label={t(expanded?'Collapse replay':'Expand replay')} icon={expanded?'chevron-down':'chevron-up'} onPress={toggle}/>
    </View>
    <ReplaySlider elapsed={elapsed} duration={duration} start={()=>send({type:'pause'})} seek={ms=>send({type:'seek',ms})}/>
    {!compact&&<View style={[s.row,{justifyContent:'space-between',marginBottom:8,flexWrap:'wrap'}]}>
      <Text translate={false} style={[s.value,{color:p.text}]}>{replayTime(elapsed)}</Text>
      {distance&&<Text translate={false} style={[s.value,{color:p.muted}]}>{distance}</Text>}
      <Text translate={false} style={[s.value,{color:p.muted}]}>{replayTime(duration)}</Text>
    </View>}
    <View style={s.row}>
      {!short&&<IconButton label={t('Back 30 seconds')} icon="play-back-outline" disabled={!elapsed}
        onPress={()=>send({type:'jump',ms:-30000})}/>}
      <PressMotion accessibilityRole="button" accessibilityLabel={action} accessibilityState={{busy:loading,disabled}}
        disabled={disabled} onPress={()=>send({type:'toggle'})} style={[s.play,{backgroundColor:p.accent,opacity:disabled?.5:1}]}>
        <Ionicons name={playing?'pause':'play'} size={21} color={onAccent}/>
        {withText&&<Text translate={false} style={[s.bold,{color:onAccent}]}>{action}</Text>}
      </PressMotion>
      {!short&&<IconButton label={t('Forward 30 seconds')} icon="play-forward-outline" disabled={elapsed>=duration}
        onPress={()=>send({type:'jump',ms:30000})}/>}
    </View>
  </View>;
}
const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:8},
  title:{flex:1,minWidth:0,fontSize:19,fontWeight:'700',letterSpacing:-.35},
  clock:{flex:1,minWidth:0,gap:2},
  elapsed:{fontSize:14,fontWeight:'700'},
  bold:{fontSize:16,fontWeight:'700'},
  value:{fontSize:13,fontVariant:['tabular-nums'],fontWeight:'500'},
  rate:{alignItems:'center',justifyContent:'center',minWidth:46,minHeight:44,borderRadius:14,paddingHorizontal:7},
  play:{flex:1,minWidth:44,minHeight:46,alignItems:'center',justifyContent:'center',borderRadius:15,flexDirection:'row',gap:6},
});

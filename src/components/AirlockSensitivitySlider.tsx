// SPDX-License-Identifier: AGPL-3.0-only
import Slider from '@react-native-community/slider';
import React,{useState} from 'react';
import {StyleSheet,View} from 'react-native';
import {defaultSensitivity,sensitivityLevel,type Sensitivity} from '../bluetooth/plugins/proximitySensitivity';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import MotionView from './MotionView';
import PressMotion from './PressMotion';
import {motionProps} from './WebMotion';
import {usePalette} from './ui';

type Props={
  lock:boolean;
  value?:Sensitivity;
  disabled:boolean;
  save:(next:Sensitivity)=>Promise<void>;
};

const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:6},
  title:{fontSize:14,fontWeight:'600',flexGrow:1,flexShrink:1},
  label:{fontSize:13,fontVariant:['tabular-nums']},
  edge:{flex:1,fontSize:13},
  reset:{minHeight:44,minWidth:44,paddingHorizontal:6,justifyContent:'center',alignItems:'center'},
  note:{fontSize:13,lineHeight:19,marginTop:4},
});
export default function AirlockSensitivitySlider({lock,value,disabled,save}:Props){
  const p=usePalette();
  const [preview,setPreview]=useState<Sensitivity>();
  const current=sensitivityLevel(value),shown=preview??current;
  const title=t(lock?'Lock sensitivity':'Unlock sensitivity');
  const low=t(lock?'Later':'Closer'),high=t(lock?'Sooner':'Farther away');
  const label=shown+' / 5';
  const position=shown===defaultSensitivity?t('Default'):shown<defaultSensitivity?low:high;
  function commit(level:Sensitivity){
    if(disabled||level===current){setPreview(undefined);return;}
    setPreview(level);
    void save(level).finally(()=>setPreview(undefined));
  }
  return <MotionView {...motionProps('content')} style={{backgroundColor:p.bg,borderRadius:16,padding:12}}>
    <View style={s.row}>
      <Text translate={false} style={[s.title,{color:p.text}]}>{title}</Text>
      <Text translate={false} style={[s.label,{color:p.muted}]}>{label}</Text>
    </View>
    <Slider minimumValue={1} maximumValue={5} step={1} value={current} disabled={disabled}
      style={{width:'100%',height:44}} minimumTrackTintColor={p.accent} maximumTrackTintColor={p.line}
      thumbTintColor={p.accent} accessibilityLabel={title}
      accessibilityValue={{min:1,max:5,now:shown,text:label+', '+position}}
      onValueChange={n=>setPreview(sensitivityLevel(Math.round(n)))}
      onSlidingComplete={n=>commit(sensitivityLevel(Math.round(n)))}/>
    <View style={s.row}>
      <Text translate={false} style={[s.edge,{color:p.muted}]}>{low}</Text>
      <PressMotion accessibilityRole="button" disabled={disabled||current===defaultSensitivity}
        accessibilityLabel={t('Reset to default')+', '+title} style={s.reset} onPress={()=>commit(defaultSensitivity)}>
        <Text style={{fontWeight:'600',fontSize:13,color:current===defaultSensitivity?p.muted:p.text}}>
          {current===defaultSensitivity?'Default':'Reset'}
        </Text>
      </PressMotion>
      <Text translate={false} style={[s.edge,{color:p.muted,textAlign:'right'}]}>{high}</Text>
    </View>
    {!lock&&shown>defaultSensitivity&&<Text accessibilityLiveRegion="polite" style={[s.note,{color:p.dark?'#FFB56D':'#994200'}]}>
      At this level your scooter can unlock before you reach it.
    </Text>}
  </MotionView>;
}

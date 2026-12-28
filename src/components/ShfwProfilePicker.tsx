// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useEffect,useMemo,useState} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import {Gesture,GestureDetector} from 'react-native-gesture-handler';
import Animated,{Easing,ReduceMotion,useAnimatedStyle,useSharedValue,withTiming} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import {PROFILES,ProfileNumber} from '../bluetooth/plugins/pro2ShfwLayout';
import {PROFILE_ICONS,ProfileLabel} from '../bluetooth/plugins/shfwPreferences';
import {t} from '../i18n/core';
import {usePalette} from './ui';
import {useReducedMotion} from './WebMotion';

export function profileTitle(number:ProfileNumber,label?:ProfileLabel) {
  return label?.name || t('Profile')+' '+number;
}

interface Props {
  value:ProfileNumber;
  labels:readonly ProfileLabel[];
  onSelect:(n:ProfileNumber)=>void;
  disabled?:boolean;
  label:string;
}

/** The sliding outline is a preview. The selected radio always reflects the
 * caller's confirmed value, even if a command is slow or gets rejected. */
export default function ShfwProfilePicker({value,labels,onSelect,disabled=false,label}:Props) {
  const p=usePalette(), reduced=useReducedMotion();
  const [width,setWidth]=useState(0);
  const position=useSharedValue(value-1);
  const move=useMemo(()=>({duration:185,easing:Easing.out(Easing.cubic),reduceMotion:ReduceMotion.System}),[]);
  useEffect(()=>{
    position.set(reduced ? value-1 : withTiming(value-1,move));
  },[value,position,reduced,move]);
  const pan=useMemo(()=>Gesture.Pan().enabled(!disabled && width>0).activeOffsetX([-8,8]).failOffsetY([-10,10])
    .onUpdate(e=>{
      position.set(Math.max(0, Math.min(2, 3*e.x/width-.5)));
    })
    .onEnd(e=>{
      const index=Math.max(0,Math.min(2,Math.floor(3*e.x/width)));
      if (index!==value-1) scheduleOnRN(onSelect,(index+1) as ProfileNumber);
    })
    .onFinalize(()=>{position.set(reduced ? value-1 : withTiming(value-1,move));}),
    [disabled,width,position,move,onSelect,reduced,value]);
  const selection=useAnimatedStyle(()=>({transform:[{translateX:position.get()*width/3}]}));
  return <View style={[s.track,{backgroundColor:p.bg}]}>
    <GestureDetector gesture={pan} touchAction="pan-y">
      <Animated.View accessibilityRole="radiogroup" accessibilityLabel={label}
        onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={s.row}>
        <Animated.View pointerEvents="none" style={[s.pill,{borderColor:p.accent,backgroundColor:p.card},selection]}/>
        {PROFILES.map(number=>{
          const selected=number===value, item=labels[number-1], title=profileTitle(number,item);
          const description=[...new Set([t('Profile')+' '+number,title,...(item?.icon?[t(PROFILE_ICONS[item.icon])]:[])])].join(', ');
          const color=selected?p.accent:p.text;
          return <Pressable key={number} accessibilityRole="radio" accessibilityLabel={description}
            aria-checked={selected} accessibilityState={{selected,disabled}} disabled={disabled}
            onPress={()=>{if(!selected)onSelect(number);}}
            style={({pressed})=>[s.option,{opacity:pressed?.64:disabled&&!selected?.58:1}]}>
            {item?.icon ? <Ionicons name={item.icon} size={22} color={color} accessible={false}/> :
              <Text numberOfLines={2} style={[s.text,{color}]}>{title}</Text>}
          </Pressable>;
        })}
      </Animated.View>
    </GestureDetector>
  </View>;
}
const s=StyleSheet.create({
  track:{padding:4,borderRadius:18},row:{flexDirection:'row',position:'relative'},
  option:{flex:1,minHeight:46,paddingHorizontal:4,paddingVertical:6,justifyContent:'center',alignItems:'center'},
  pill:{position:'absolute',top:0,bottom:0,left:0,width:'33.333333%',borderRadius:14,borderWidth:1.5},
  text:{fontSize:14,fontWeight:'700',textAlign:'center'},
});

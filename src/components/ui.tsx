// SPDX-License-Identifier: AGPL-3.0-only
import {useCoordinateActivity} from '../services/useCoordinateActivity';
import Text from './LocalizedText';
import React, {createContext, useContext, useEffect} from 'react';
import PressMotion from './PressMotion';
import {motionProps, useReducedMotion} from './WebMotion';
import Animated, {Easing, useSharedValue, useAnimatedStyle, withRepeat, withTiming, cancelAnimation, ReduceMotion} from 'react-native-reanimated';
import {AppState, Keyboard, ActivityIndicator, StyleSheet, useColorScheme, View, TextInput, TextInputProps} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import RideSymbol from './RideSymbol';
import {t} from '../i18n/core';
import {useLanguage} from '../i18n/react';

const accent = {accentLight:'#007F6D',accentDark:'#64DCC5'};
const lightPalette = {...accent, dark:false, bg:'#F4F7F8', card:'#FFFFFF', text:'#162C35', muted:'#536B76', line:'#E6ECEF', accent:accent.accentLight};
const darkPalette = {...accent, dark:true, bg:'#101B21', card:'#1A2930', text:'#F6FAFC', muted:'#A5B8C0', line:'#30434B', accent:accent.accentDark};
const PaletteContext = createContext<typeof lightPalette | null>(null);
export const PaletteProvider = PaletteContext.Provider;
export function usePalette() {
  useLanguage();
  const inherited = useContext(PaletteContext);
  const theme = useColorScheme();
  return inherited ?? (theme === 'dark' ? darkPalette : lightPalette);
}

type ButtonProps = {
  title: string; onPress(): void; secondary?: boolean; disabled?: boolean;
  fillRow?: boolean; paired?: boolean; loading?: boolean; progress?: number | null; icon?: keyof typeof Ionicons.glyphMap;
};
export function Button({title,onPress,fillRow=false,paired=false,secondary=false,disabled=false,loading=false,progress=null,icon='chevron-forward'}:ButtonProps) {
  const p = usePalette();
  const color = secondary ? p.text : p.dark ? '#102A28' : '#FFFFFF';
  const fill = secondary ? p.line : p.accent;
  const fraction = progress !== null && Number.isFinite(progress) ? Math.min(1,Math.max(0,progress)) : null;
  return <PressMotion {...motionProps('button')} accessibilityRole="button" accessibilityLabel={t(title)}
    accessibilityState={{disabled:disabled || loading,busy:loading}}
    accessibilityValue={loading && fraction!==null ? {min:0,max:100,now:Math.round(fraction*100)} : undefined}
    aria-busy={loading} disabled={disabled || loading} onPress={onPress}
    style={({pressed})=>[styles.button, fillRow && {flexGrow:1}, paired && {paddingHorizontal:10,paddingVertical:8,minHeight:58,gap:6}, {
      backgroundColor:loading ? darkenButton(fill) : fill,
      opacity:disabled && !loading ? .45 : pressed ? .8 : 1,
    }]} >
    {loading && (fraction === null ? <IndeterminateFill color={fill}/> :
      <View pointerEvents="none" style={[styles.fill,{width:`${fraction*100}%`,backgroundColor:fill}]}/>)}
    {loading ? <ActivityIndicator color={color} size="small"/> : icon && <Ionicons name={icon} size={19} color={color}/>}
    <Text style={[styles.buttonLabel,paired&&{fontSize:15,lineHeight:19},{color}]}>{title}</Text>
  </PressMotion>;
}

function darkenButton(color:string) {
  return /^#[a-f0-9]{6}$/i.test(color) ? '#'+[1,3,5].map(i=>Math.round(parseInt(color.slice(i,i+2),16)*.62).toString(16).padStart(2,'0')).join('') : color;
}

// A determinate transfer changes only the fill width. It never sets up a
// looping animation or subscribes to foreground events on every progress tick.
function IndeterminateFill({color}:{color:string}) {
  const motion=useSharedValue(0), width=useSharedValue(0), reduced=useReducedMotion();
  useEffect(()=>{
    if (reduced) return;
    const apply=()=>{
      cancelAnimation(motion);
      motion.set(0);
      if (AppState.currentState==='active') {
        motion.set(withRepeat(withTiming(1,{duration:1400,easing:Easing.linear,reduceMotion:ReduceMotion.System}),-1,false));
      }
    };
    apply();
    const sub=AppState.addEventListener('change',apply);
    return ()=>{sub.remove();cancelAnimation(motion);};
  },[motion,reduced]);
  const sweep=useAnimatedStyle(()=>({transform:reduced ? [] : [{translateX:width.get()*(-.35+motion.get()*1.35)}]}));
  return <View pointerEvents="none" onLayout={event=>width.set(event.nativeEvent.layout.width)} style={StyleSheet.absoluteFill}>
    <Animated.View style={[styles.fill,{width:reduced?'100%':'35%',backgroundColor:color},sweep]}/>
  </View>;
}

export function Field({label,...props}:TextInputProps & {label:string}) {
  const p=usePalette(), resolving=useCoordinateActivity(props.value??'');
  return <View style={{gap:6}}>
    <Text style={{color:p.muted,fontSize:13,fontWeight:'600'}}>{label}</Text>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
      {resolving&&<ActivityIndicator size="small" color={p.muted}/>}
      <TextInput disableFullscreenUI returnKeyType="done" onSubmitEditing={Keyboard.dismiss} {...motionProps('field')} accessibilityLabel={t(label)}
        placeholderTextColor={p.muted} {...props} placeholder={props.placeholder?t(props.placeholder):undefined}
        style={[styles.field,{flex:1,color:resolving?p.muted:p.text,backgroundColor:p.bg,borderColor:p.line},props.style]}/>
    </View>
  </View>;
}

export const styles = StyleSheet.create({
  button: {minHeight:50,minWidth:0,borderRadius:16,paddingHorizontal:16,paddingVertical:11,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:8,overflow:'hidden'},
  buttonLabel: {minWidth:0,flexShrink:1,fontSize:16,fontWeight:'700',textAlign:'center'},
  fill: {position:'absolute',top:0,bottom:0,left:0},
  field: {minHeight:46,minWidth:0,borderWidth:1,borderRadius:13,padding:13,fontSize:16},
  card: {padding:18,borderRadius:22,gap:12},
  title: {fontSize:32,fontWeight:'800',letterSpacing:-1},
  subtitle: {fontSize:15,lineHeight:22},
});

type IconButtonProps = {
  label:string; icon:keyof typeof Ionicons.glyphMap | 'phone-hangup-outline' | 'video-pin';
  onPress():void; disabled?:boolean; muted?:boolean; loading?:boolean;
};
export function IconButton({label,icon,onPress,disabled=false,muted=false,loading=false}:IconButtonProps) {
  const p=usePalette();
  const color=muted ? p.muted : p.accent;
  return <PressMotion accessibilityRole="button" accessibilityLabel={t(label)} accessibilityState={{disabled:disabled||loading,busy:loading}}
    disabled={disabled||loading} onPress={onPress}
    style={({pressed})=>({minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:14,backgroundColor:p.line,opacity:disabled&&!loading?.45:pressed?.75:1})}>
    {loading ? <ActivityIndicator size="small" color={p.accent}/> :
      icon==='phone-hangup-outline' ? <RideSymbol name="phone-hangup-outline" size={22} color="#D75451"/> :
      icon==='video-pin' ? <RideSymbol name="pin" size={22} color={color}/> :
      <Ionicons name={icon} size={22} color={icon==='trash-outline'?'#D75451':color}/>}
  </PressMotion>;
}

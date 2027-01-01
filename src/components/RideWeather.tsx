// SPDX-License-Identifier: AGPL-3.0-only
import React,{useCallback,useLayoutEffect,useRef,useState} from 'react';
import {ActivityIndicator,type GestureResponderEvent,type LayoutChangeEvent,Platform,Pressable,ScrollView,StyleSheet,Switch,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated,{Easing,ReduceMotion,useAnimatedStyle,useSharedValue,withTiming} from 'react-native-reanimated';
import {t} from '../i18n/core';
import type {Fix, Vehicle} from '../core/types';
import {useSampleData} from '../services/sampleData';
import {useRideWeather,useWeatherPermission,setWeatherPermission} from '../services/useRideWeather';
import {Button,usePalette} from './ui';
import {scheduleOnRN} from 'react-native-worklets';
import {weatherTiming,type WeatherSize} from './weatherMotion';
import WeatherGlass from './WeatherGlass';
import {useWeatherDialog} from './useWeatherDialog';
import PressMotion from './PressMotion';
import Text from './LocalizedText';
import {motionProps,useReducedMotion} from './WebMotion';
import Brand from './Brand';
import {useAppVisible} from './WebEntryGate';
import WeatherOverview,{WeatherGlyph,WeatherHero,weatherDetail,weatherTitle} from './WeatherOverview';

const benefit='See the next 3 hours for your ride and browse up to five days.';
const privacy='While Explore is open, Open-Meteo and MET Norway receive your approximate location and IP address. Your route stays private.';
function PermissionDetails({error}:{error:boolean}){
  const p=usePalette();
  return <>
    <Text style={{color:p.text,fontSize:15}}>{privacy}</Text>
    {error && <Text accessibilityRole="alert" style={{color:p.dark?'#FFBBC0':'#A12833'}}>Could not save your weather preference. Try again.</Text>}
  </>;
}

export function WeatherPreference(){
  const p=usePalette(),permission=useWeatherPermission();
  return <>
    <View style={s.row}>
      <Ionicons name="partly-sunny-outline" color={p.accent} size={24}/>
      <Text style={[s.heading,{color:p.text}]}>Ride weather</Text>
      <Switch accessibilityLabel={t('Ride weather')} value={permission.enabled}
        disabled={!permission.ready || permission.saving} onValueChange={value=>void setWeatherPermission(value)}/>
    </View>
    <PermissionDetails error={permission.error}/>
  </>;
}

type Props={
  compact:boolean;fix:Fix|null;kind:Vehicle['kind'];miles:boolean;now:number;top:number;
  focused:boolean;capture:boolean;covered?:boolean;overlayHeight:number;blurTarget:React.RefObject<View|null>;
};
const emptySize={width:0,height:0};
type PanelState='closed'|'open'|'closing';

function measurement(set:React.Dispatch<React.SetStateAction<WeatherSize>>){
  return ({nativeEvent:{layout:{width,height}}}:LayoutChangeEvent)=>{
    set(old=>old.width===width && old.height===height?old:{width,height});
  };
}
function keyboardEvent(event:GestureResponderEvent){
  if(Platform.OS!=='web')return false;
  const source=event.nativeEvent as unknown as {detail?:number;key?:string};
  return source.detail===0 || !!source.key;
}

export default function RideWeather(props:Props){
  const visible=useAppVisible() && props.focused;
  return visible?<WeatherControl {...props}/>:null;
}
function WeatherControl({compact,fix,kind,miles,now,top,capture,covered=false,overlayHeight,blurTarget}:Props){
  const p=usePalette();
  const {height}=useWindowDimensions();
  const insets=useSafeAreaInsets();
  const [state,setState]=useState<PanelState>('closed');
  const [pill,setPill]=useState(emptySize);
  const [panel,setPanel]=useState(emptySize);
  const dialog=useRef<View>(null);
  const [instant,setInstant]=useState(false);
  const reduced=useReducedMotion();
  const progress=useSharedValue(0);
  const permission=useWeatherPermission();
  const sample=useSampleData().enabled || capture;
  const hasPermission=permission.enabled || sample;
  const report=useRideWeather(fix,kind,now,permission.enabled,sample);
  const {outlook,forecasts,waiting,stale,loading}=report;
  const next=outlook?.next;
  const name=[t('Ride weather'),sample?t('Sample forecast'):'',stale?t('Cached forecast'):'',
    ...(next?[t('Next 3 hours'),weatherTitle(next),weatherDetail(next)]:[])].filter(Boolean).join(', ');
  const open=state==='open';
  const mounted=state!=='closed';
  const expanded=open && panel.height>0;
  const closing=state==='closing';
  const close=useCallback((keyboard=false)=>{
    setInstant(keyboard);
    setState(current=>keyboard?'closed':current==='open'?'closing':current);
  },[]);
  const finishClose=useCallback(()=>{
    setState(current=>current==='closing'?'closed':current);
  },[]);
  useWeatherDialog(open,dialog,close);
  useLayoutEffect(()=>{
    if(!mounted){
      progress.set(0);
      return;
    }
    if(!expanded && !closing)return;
    const to=expanded?1:0;
    if(instant){
      progress.set(to);
      return;
    }
    // Only the two content layers crossfade. A reversal retargets from the
    // current presentation instead of tearing down and reopening a modal.
    progress.set(withTiming(to,{
      duration:reduced?weatherTiming.fade:expanded?weatherTiming.enter:weatherTiming.exit,
      easing:reduced?Easing.bezier(.23,1,.32,1):Easing.bezier(...weatherTiming.curve),
      reduceMotion:reduced?ReduceMotion.Never:ReduceMotion.System,
    },finished=>{
      if(finished && to===0)scheduleOnRN(finishClose);
    }));
  },[mounted,expanded,closing,instant,reduced,progress,finishClose]);
  const wordmark=useAnimatedStyle(()=>({
    opacity:reduced?1-progress.get():Math.max(0,1-progress.get()*3),
  }));
  const detail=useAnimatedStyle(()=>{
    const value=progress.get();
    return {
      opacity:reduced?value:Math.max(0,(value-.55)/.45),
      transform:[{scale:reduced?1:.95+.05*value}],
    };
  });
  const expand={
    ...motionProps('button'),accessibilityRole:'button' as const,accessibilityState:{expanded:open},
    'aria-expanded':open,onPress:(e:GestureResponderEvent)=>{
      if(!mounted)setPanel(emptySize);
      setInstant(keyboardEvent(e));
      setState('open');
    },
  };
  const brand=<View style={s.brand}><Brand compact={compact}/></View>;
  const symbol=<View style={s.extension}>
    <View style={[s.rule,{backgroundColor:p.text+'36'}]}/>
    <WeatherGlyph size={23} reading={next} stale={stale}/>
  </View>;
  return <View style={[StyleSheet.absoluteFill,mounted&&{zIndex:110}]} pointerEvents={covered?'none':'box-none'} accessibilityViewIsModal={mounted}
    {...(Platform.OS==='web'?{inert:covered}:{})}
    accessibilityElementsHidden={covered} importantForAccessibility={covered?'no-hide-descendants':'auto'} aria-hidden={covered}
    onAccessibilityEscape={()=>close()}>
    {mounted && <Pressable accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      accessible={false} focusable={false} onPress={()=>close()} style={StyleSheet.absoluteFill}/>}
    <View pointerEvents="box-none" style={[s.anchor,{
      top,left:insets.left+16,right:insets.right+16,bottom:insets.bottom+12,
    }]}>
      <WeatherGlass compact={pill} panel={mounted?panel:emptySize} expanded={expanded} progress={progress}
        reduced={reduced||instant} blurTarget={blurTarget}/>
      <Animated.View onLayout={measurement(setPill)} style={[s.pill,wordmark]}
        pointerEvents={open?'none':'auto'} accessibilityElementsHidden={open}
        importantForAccessibility={open?'no-hide-descendants':'auto'} aria-hidden={open}>
        {Platform.OS==='web'?<>
          {brand}
          <PressMotion {...expand} accessibilityLabel={name}>{symbol}</PressMotion>
        </>:<PressMotion {...expand} accessibilityLabel={t('Velunivo')+', '+name} style={s.pill}>
          {brand}{symbol}
        </PressMotion>}
      </Animated.View>
      {mounted && <Animated.View ref={dialog} onLayout={measurement(setPanel)}
        style={[s.panel,Platform.OS!=='web' && {maxHeight:Math.max(80,Math.min(height-insets.bottom,overlayHeight)-top-12)},detail]}
        role="dialog" aria-modal aria-label={t('Ride weather')} pointerEvents={open?'auto':'none'}>
        <ScrollView style={{flexShrink:1,minHeight:0}} contentContainerStyle={s.body}
          contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled">
          <View style={[s.row,s.top]}>
            {next?<WeatherHero next={next} kind={kind} stale={stale} sample={sample}/>:
              <Text accessibilityRole="header" style={[s.heading,{color:p.text}]}>Ride weather</Text>}
            <PressMotion accessibilityRole="button" accessibilityLabel={t('Close')} style={s.close}
              onPress={e=>close(keyboardEvent(e))}>
              <Ionicons name="close-circle" size={27} color={p.text}/>
            </PressMotion>
          </View>
          {!hasPermission?<View style={s.stack}>
            <Text style={{color:p.text,fontSize:17,fontWeight:'600'}}>{benefit}</Text>
            <PermissionDetails error={permission.error}/>
            <Button title={t('Enable ride weather')} icon="partly-sunny-outline" disabled={!permission.ready}
              onPress={()=>void setWeatherPermission(true)} loading={permission.saving}/>
            <Text style={{color:p.text,fontSize:13}}>Turn off anytime in Settings → Privacy & data.</Text>
          </View>:outlook && forecasts?<WeatherOverview {...{outlook,miles,forecasts,stale,sample,loading}}/>:
            waiting?<Text style={{color:p.text}}>Waiting for a recent location. Allow location access in Explore to see the local forecast.</Text>:
              loading?<View style={s.row}>
                <ActivityIndicator color={p.accent}/>
                <Text style={{color:p.text,flexShrink:1}} accessibilityLiveRegion="polite">Checking the forecast…</Text>
              </View>:<View style={s.stack}>
                <Text style={{color:p.text}}>Weather is unavailable right now.</Text>
                <Button title={t('Try again')} icon="refresh-outline" onPress={report.refresh} secondary/>
              </View>}
        </ScrollView>
      </Animated.View>}
    </View>
  </View>;
}
const s=StyleSheet.create({
  pill:{borderRadius:19,flexDirection:'row',alignItems:'center',overflow:'hidden'},
  brand:{paddingLeft:12,paddingRight:10,paddingVertical:4,minHeight:52,justifyContent:'center'},
  extension:{flexDirection:'row',alignItems:'center',width:54,minHeight:52,gap:12},
  rule:{width:1,height:23},
  anchor:{position:'absolute',maxWidth:456,alignItems:'flex-start'},
  panel:{position:'absolute',top:0,left:0,width:'100%',maxHeight:'100%',borderRadius:26,overflow:'hidden',transformOrigin:'left top'},
  row:{flexDirection:'row',alignItems:'center',gap:12},
  top:{marginRight:-9,paddingTop:9,paddingBottom:8},
  heading:{fontSize:19,letterSpacing:-.35,fontWeight:'800',flex:1},
  close:{width:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  body:{paddingHorizontal:18,paddingBottom:10,paddingTop:3},
  stack:{gap:14},
});

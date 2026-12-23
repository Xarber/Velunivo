// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Modal,Platform,Pressable,ScrollView,StyleSheet,Switch,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import Animated,{Easing,ReduceMotion,useAnimatedStyle,useSharedValue,withTiming} from 'react-native-reanimated';
import {t} from '../i18n/core';
import type {Fix, Vehicle} from '../core/types';
import {useSampleData} from '../services/sampleData';
import {useRideWeather,useWeatherPermission,setWeatherPermission} from '../services/useRideWeather';
import {Button,usePalette} from './ui';
import GlassSurface from './GlassSurface';
import PressMotion from './PressMotion';
import Text from './LocalizedText';
import {motionProps,useReducedMotion} from './WebMotion';
import Brand from './Brand';
import {useAppVisible} from './WebEntryGate';
import WeatherOverview,{WeatherGlyph,WeatherHero,weatherDetail,weatherTitle} from './WeatherOverview';

const benefit='See the next 3 hours for your ride and browse the full day.';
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

function WeatherPanel({top,anchor,onClose,heading,children}:{
  top:number;anchor:number;onClose:()=>void;heading?:React.ReactNode;children:React.ReactNode;
}){
  const p=usePalette(),reduced=useReducedMotion();
  const {height,width}=useWindowDimensions();
  const insets=useSafeAreaInsets();
  const [leaving,setLeaving]=useState(false);
  const progress=useSharedValue(reduced?1:0);
  useEffect(()=>{
    if(reduced){progress.set(leaving?0:1);return;}
    progress.set(withTiming(leaving?0:1,{
      duration:leaving?140:215,easing:Easing.bezier(.23,1,.32,1),reduceMotion:ReduceMotion.System,
    }));
  },[leaving,progress,reduced]);
  useEffect(()=>{
    if(!leaving)return;
    const timer=setTimeout(onClose,reduced?0:145);
    return ()=>clearTimeout(timer);
  },[leaving,onClose,reduced]);
  const animated=useAnimatedStyle(()=>({
    opacity:progress.get(),transform:[{translateY:-6*(1-progress.get())},{scale:.87+.13*progress.get()}],
  }));
  function close(){setLeaving(true);}
  const panelWidth=Math.min(456,width-insets.left-insets.right-24);
  const panelTop=Math.max(insets.top+6,top);
  const maxHeight=Math.max(100,height-panelTop-insets.bottom-12);
  return <Modal transparent animationType="none" presentationStyle="overFullScreen" onRequestClose={close}
    supportedOrientations={['portrait','portrait-upside-down','landscape-left','landscape-right']} statusBarTranslucent>
    <View style={{flex:1}} accessibilityViewIsModal onAccessibilityEscape={close}>
      <Pressable accessibilityElementsHidden importantForAccessibility="no-hide-descendants" accessible={false}
        onPress={close} style={StyleSheet.absoluteFill}/>
      <Animated.View style={[s.panel,{top:panelTop,left:12+insets.left,width:panelWidth,maxHeight,
        transformOrigin:Math.min(anchor+4,panelWidth-24)+'px 26px'},animated]}>
        <GlassSurface expanded style={[s.glass,{maxHeight}]}>
          <View style={[s.row,s.top]}>
            {heading??<Text accessibilityRole="header" style={[s.heading,{color:p.text}]}>Ride weather</Text>}
            <PressMotion accessibilityRole="button" accessibilityLabel={t('Close')} style={s.close} onPress={close}>
              <Ionicons name="close-circle" size={27} color={p.text}/>
            </PressMotion>
          </View>
          <ScrollView style={{flexShrink:1,minHeight:0}} contentContainerStyle={s.body}
            contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </GlassSurface>
      </Animated.View>
    </View>
  </Modal>;
}
type Props={compact:boolean;fix:Fix|null;kind:Vehicle['kind'];miles:boolean;now:number;top:number;focused:boolean;capture:boolean};
export default function RideWeather({compact,fix,kind,miles,now,top,focused,capture}:Props){
  const p=usePalette();
  const [open,setOpen]=useState(false);
  const [anchor,setAnchor]=useState(0);
  const reduced=useReducedMotion();
  const reveal=useSharedValue(0);
  useEffect(()=>{
    reveal.set(withTiming(1,{duration:reduced?0:215,easing:Easing.bezier(.23,1,.32,1),reduceMotion:ReduceMotion.System}));
  },[reveal,reduced]);
  const extension=useAnimatedStyle(()=>({width:54*reveal.get(),opacity:reveal.get()}));
  const permission=useWeatherPermission();
  const sample=useSampleData().enabled || capture;
  const visible=useAppVisible() && focused;
  const hasPermission=permission.enabled || sample;
  const report=useRideWeather(fix,kind,now,permission.enabled && visible,sample);
  const {outlook,forecasts,waiting,stale,loading}=report;
  const next=outlook?.next;
  const name=[t('Ride weather'),sample?t('Sample forecast'):'',stale?t('Cached forecast'):'',
    ...(next?[t('Next 3 hours'),weatherTitle(next),weatherDetail(next)]:[])].filter(Boolean).join(', ');
  const close=React.useCallback(()=>setOpen(false),[]);
  const expand={
    ...motionProps('button'), accessibilityRole:'button' as const, accessibilityState:{expanded:open},
    'aria-expanded':open, onPress:()=>setOpen(true),
  };
  const brand=<View style={s.brand} onLayout={e=>setAnchor(e.nativeEvent.layout.width+25)}><Brand compact={compact}/></View>;
  const symbol=<View style={s.extension}>
    <View style={[s.rule,{backgroundColor:p.text+'36'}]}/>
    <WeatherGlyph size={23} reading={next} stale={stale}/>
  </View>;
  // One shared glass shape. Only web keeps a separate logo hit target because
  // clicking the wordmark there reopens the landing page.
  return <>
    {Platform.OS==='web'?<GlassSurface style={s.pill}>
      {brand}
      <Animated.View style={[s.reveal,extension]}>
        <PressMotion {...expand} accessibilityLabel={name}>{symbol}</PressMotion>
      </Animated.View>
    </GlassSurface>:<PressMotion {...expand} accessibilityLabel={t('Velunivo')+', '+name}>
      <GlassSurface style={s.pill} interactive>
        {brand}<Animated.View style={[s.reveal,extension]}>{symbol}</Animated.View>
      </GlassSurface>
    </PressMotion>}
    {open && visible && <WeatherPanel top={top} anchor={anchor} onClose={close}
      heading={next && <WeatherHero next={next} kind={kind} stale={stale} sample={sample}/>}>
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
    </WeatherPanel>}
  </>;
}
const s=StyleSheet.create({
  pill:{borderRadius:19,flexDirection:'row',alignItems:'center',overflow:'hidden'},
  brand:{paddingLeft:12,paddingRight:10,paddingVertical:4,minHeight:52,justifyContent:'center'},
  reveal:{overflow:'hidden'},
  extension:{flexDirection:'row',alignItems:'center',width:54,minHeight:52,gap:12},
  rule:{width:1,height:23},
  panel:{position:'absolute'},
  glass:{borderRadius:26,overflow:'hidden'},
  row:{flexDirection:'row',alignItems:'center',gap:12},
  top:{paddingLeft:18,paddingRight:8,paddingTop:11,paddingBottom:7},
  heading:{fontSize:19,letterSpacing:-.35,fontWeight:'800',flex:1},
  close:{width:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  body:{paddingHorizontal:18,paddingBottom:10,paddingTop:3},
  stack:{gap:14},
});

// SPDX-License-Identifier: AGPL-3.0-only
import Slider from '@react-native-community/slider';
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useState,useSyncExternalStore} from 'react';
import {Modal,ScrollView,StyleSheet,Switch,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {extendedRange,LimitKey,normalMaximum} from '../bluetooth/plugins/stationaryLimits';
import type {useShfw} from '../bluetooth/plugins/useShfw';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import MotionView from './MotionView';
import PressMotion from './PressMotion';
import {motionProps} from './WebMotion';
import {Button,styles,usePalette} from './ui';

type Store=NonNullable<ReturnType<typeof useShfw>['store']>;
type Props={store:Store;local:ReturnType<typeof useShfw>['local'];disabled?:boolean};
const labels:Record<LimitKey,string>={
  lockLimitKmh:'Lock vehicle',unlockLimitKmh:'Unlock vehicle',
  speedLimitKmh:'Change speed limits',wheelLimitKmh:'Wheel adjustment limit',
};
const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10,minHeight:44},
  name:{fontWeight:'600',flex:1,fontSize:16},
  note:{fontSize:13,lineHeight:19},
  warning:{maxWidth:510,width:'100%',alignSelf:'center',gap:18,padding:24},
});
export function StationarySlider({store,local,disabled,setting}:Props&{setting:LimitKey}){
  const p=usePalette();
  const max=useSyncExternalStore(extendedRange.subscribe,extendedRange.maximum,()=>normalMaximum);
  const [preview,setPreview]=useState<number>();
  const limit=local.preferences[setting],shown=Math.min(max,preview??limit);
  const text=shown===0?t('Stationary'):shown+' km/h';
  const color=shown>normalMaximum?(p.dark?'#ff8b89':'#af1010'):p.accent;
  return <View>
    <View style={s.row}>
      <Text style={[s.name,{color:p.text}]}>{labels[setting]}</Text>
      <Text style={{fontWeight:'700',fontVariant:['tabular-nums'],color}}>{text}</Text>
    </View>
    <Slider minimumValue={0} maximumValue={max} step={1} value={limit}
      accessibilityLabel={t(labels[setting])} accessibilityValue={{min:0,max,now:shown,text}}
      minimumTrackTintColor={color} maximumTrackTintColor={p.line} thumbTintColor={color}
      style={{width:'100%',height:44}} disabled={disabled||local.saving||!local.ready}
      onValueChange={n=>setPreview(Math.round(n))}
      onSlidingComplete={n=>void store.setThreshold(setting,Math.round(n)).finally(()=>setPreview(undefined))}/>
  </View>;
}

export function StationarySettings({store,local,disabled}:Props){
  const p=usePalette();
  const [open,setOpen]=useState(false);
  return <View style={[styles.card,{backgroundColor:p.card}]}>
    <PressMotion accessibilityRole="button" accessibilityState={{expanded:open}}
      style={s.row} onPress={()=>setOpen(!open)}>
      <Ionicons name="speedometer-outline" color={p.accent} size={22}/>
      <Text style={[s.name,{color:p.text}]}>Stationary limits</Text>
      <Ionicons name={open?'chevron-up':'chevron-down'} size={19} color={p.text}/>
    </PressMotion>
    {open&&<MotionView {...motionProps('content')} style={{gap:6}}>
      <Text style={[s.note,{color:p.muted}]}>Set the highest reported speed allowed for each action. Choose zero to require a full stop.</Text>
      <StationarySlider store={store} local={local} disabled={disabled} setting="lockLimitKmh"/>
      <StationarySlider store={store} local={local} disabled={disabled} setting="unlockLimitKmh"/>
      <Text style={[s.note,{color:p.muted}]}>Automatic actions always use the lower of your limit and 2 km/h.</Text>
      <Text style={[s.note,{color:p.dark?'#ffb56d':'#934000'}]}>Stop before locking. Motor resistance can make you fall.</Text>
    </MotionView>}
  </View>;
}

export function ExtendedRangeSetting(){
  const p=usePalette();
  const active=useSyncExternalStore(extendedRange.subscribe,extendedRange.enabled,()=>false);
  const [review,setReview]=useState(false);
  const dismiss=()=>setReview(false);
  return <>
    <View style={s.row}>
      <Ionicons name="warning-outline" color={p.dark?'#ff8b89':'#af1010'} size={21}/>
      <Text style={{flex:1,color:p.text}}>Extended stationary limits</Text>
      <Switch accessibilityLabel={t('Extended stationary limits')} trackColor={{true:'#bc2028'}} value={active}
        onValueChange={on=>on?setReview(true):extendedRange.set(false)}/>
    </View>
    {active&&<Text style={[s.note,{color:p.muted}]}>Higher limits expire when you turn this off or restart the app.</Text>}
    <Modal visible={review} animationType="none" presentationStyle="fullScreen" onRequestClose={dismiss}
      supportedOrientations={['portrait','portrait-upside-down','landscape-left','landscape-right']}>
      <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
        <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center'}}>
          <MotionView {...motionProps('content')} style={s.warning} accessibilityViewIsModal>
            <View style={{backgroundColor:'#8c101a',borderRadius:24,gap:14,padding:22}}>
              <Ionicons name="warning" size={40} color="white"/>
              <Text accessibilityRole="header" style={{fontSize:24,fontWeight:'800',color:'white'}}>Risk of a fall</Text>
              <Text style={{color:'white',fontSize:16,lineHeight:23}}>This allows manual controls at speeds up to 10 km/h. Locking a moving scooter can brake the wheel. Changing limits or wheel size can affect handling and speed readings.</Text>
              <Text style={{fontWeight:'700',color:'white',fontSize:16}}>Use only for stationary testing with the drive wheel off the ground. Never use while riding.</Text>
            </View>
            <Text style={{color:p.text}}>Enabling this adds slider values without changing your limits. Higher values last only for this session.</Text>
            <Button title={t('Cancel')} icon="close-outline" onPress={dismiss}/>
            <PressMotion accessibilityRole="button" onPress={()=>{extendedRange.set(true);dismiss();}}
              style={[s.row,{justifyContent:'center',paddingHorizontal:10}]}>
              <Text style={{color:p.dark?'#ff8b89':'#af1010',fontWeight:'700',textAlign:'center'}}>I understand, enable extended limits</Text>
            </PressMotion>
          </MotionView>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </>;
}

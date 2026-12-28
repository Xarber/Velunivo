// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useState} from 'react';
import {Keyboard,KeyboardAvoidingView,Platform,Pressable,ScrollView,View,type KeyboardEvent,type ScrollViewProps} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Text from './LocalizedText';
import {usePalette} from './ui';
import {useReducedMotion} from './WebMotion';
import {t} from '../i18n/core';

const phone=Platform.OS==='ios' && !Platform.isPad;
type Children={children:React.ReactNode};

// React Native tracks the focused input and the actual overlap of this scroll
// view with the keyboard. Never apply the inset to the navigator as well.
export const phoneForm:ScrollViewProps=phone?{
  automaticallyAdjustKeyboardInsets:true,
  keyboardShouldPersistTaps:'handled',
  keyboardDismissMode:'interactive',
}:{};

export default function KeyboardPage({children}:Children){
  const p=usePalette();
  if(phone)return <View style={{flex:1,backgroundColor:p.bg}}>{children}</View>;
  return <KeyboardBoundary>{children}</KeyboardBoundary>;
}

function KeyboardBoundary({children}:Children){
  const p=usePalette(),[open,setOpen]=useState(false);
  useEffect(()=>{
    const show=Keyboard.addListener('keyboardDidShow',()=>setOpen(true));
    const hide=Keyboard.addListener('keyboardDidHide',()=>setOpen(false));
    return ()=>{show.remove();hide.remove();};
  },[]);
  return <KeyboardAvoidingView style={{flex:1,backgroundColor:p.bg}} behavior={Platform.OS==='ios'?'padding':undefined}>
    {children}
    {open && <View style={{backgroundColor:p.card,paddingHorizontal:16,paddingVertical:6,alignItems:'flex-end'}}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Done')} onPress={Keyboard.dismiss}
        style={{minHeight:36,flexDirection:'row',gap:6,alignItems:'center'}}>
        <Ionicons name="chevron-down" size={18} color={p.accent}/>
        <Text style={{color:p.accent,fontWeight:'700'}}>Done</Text>
      </Pressable>
    </View>}
  </KeyboardAvoidingView>;
}

// Let the sheet grow upwards. Its bottom stays below the keyboard and only
// the inner form scrolls. Subtracting keyboard height here would count it twice.
export function usePanelKeyboard(enabled:boolean,available:number,top:number,bottom=12){
  const [open,setOpen]=useState(false);
  const reduced=useReducedMotion();
  useEffect(()=>{
    if(!phone || !enabled)return;
    const change=(visible:boolean,event?:KeyboardEvent)=>{
      if(event && !reduced)Keyboard.scheduleLayoutAnimation(event);
      setOpen(visible);
    };
    const sync=()=>change(Keyboard.isVisible());
    const subscriptions=[
      Keyboard.addListener('keyboardWillShow',event=>change(true,event)),
      Keyboard.addListener('keyboardWillHide',event=>change(false,event)),
      Keyboard.addListener('keyboardDidShow',sync),
      Keyboard.addListener('keyboardDidHide',sync),
    ];
    sync();
    return ()=>subscriptions.forEach(subscription=>subscription.remove());
  },[enabled,reduced]);
  if(!phone || !enabled || !open)return undefined;
  return {height:Math.max(0,available-top-bottom-8),bottom};
}

// The map-download card normally has no scroller. Keep its map outside the
// form and its selected square fixed while the user edits its name.
export function MapNameForm({children}:Children){
  if(!phone)return <>{children}</>;
  return <ScrollView {...phoneForm} style={{flexShrink:1}} contentContainerStyle={{gap:12}}>
    {children}
  </ScrollView>;
}

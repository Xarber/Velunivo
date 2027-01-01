// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {Pressable,ScrollView,View} from 'react-native';
import type {SheetStop} from '../core/sheetGesture';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {SheetGrip,dragSurface} from './SheetGrip';
import {usePalette} from './ui';

export function SummaryArea({limit,children}:{limit?:number;children:React.ReactNode}){
  // At large text sizes the whole summary may need to scroll. The header
  // still owns the expand gesture and tap action.
  return limit===undefined ? <View style={dragSurface}>{children}</View>
    : <ScrollView style={{maxHeight:limit,flexShrink:1}} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

export function RideSheetTitle({title,stop,onChange,short=false,recording=false,home=false,leading}:{
  title:string;stop:SheetStop;onChange(stop:SheetStop):void;short?:boolean;recording?:boolean;home?:boolean;
  leading?:React.ReactNode;
}){
  const p=usePalette();
  const open=stop!==0;
  const label=recording?(open?'Collapse recording controls':'Expand recording controls')
    :(open?'Collapse ride controls':'Expand ride controls');
  return <>
    <SheetGrip stop={stop} onChange={onChange}/>
    <View style={{paddingStart:leading?8:16,paddingEnd:8,paddingBottom:short?0:7,marginTop:short?-10:0,
      flexDirection:'row',alignItems:'center',justifyContent:'space-between'}} pointerEvents="box-none">
      {leading}
      <Text accessibilityRole="header" maxFontSizeMultiplier={home?1.6:undefined}
        style={{flex:1,color:p.text,fontWeight:'700',fontSize:short?18:21,letterSpacing:-.35}}>{title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t(label)} onPress={()=>onChange(open?0:1)}
        aria-expanded={open} accessibilityState={{expanded:open}}
        style={{width:44,minHeight:44,alignItems:'center',justifyContent:'center'}}>
        <Ionicons name={open?'chevron-down':'chevron-up'} color={p.accent} size={22}/>
      </Pressable>
    </View>
  </>;
}

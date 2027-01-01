// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {Platform,Pressable,StyleSheet,View,ViewStyle} from 'react-native';
import {SheetStop} from '../core/sheetGesture';
import {t} from '../i18n/core';
import {usePalette} from './ui';

export const dragSurface=Platform.OS==='web'?{touchAction:'none',userSelect:'none',cursor:'grab'} as unknown as ViewStyle:undefined;

export function SheetGrip({stop,onChange,rideControl=false}:{stop:SheetStop;onChange(stop:SheetStop):void;rideControl?:boolean}){
  const p=usePalette();
  const next=stop===2?1:2;
  return <Pressable testID="explore-sheet-grip" accessibilityRole="button"
    accessibilityLabel={rideControl?t(stop===2?'Collapse ride controls':'Expand ride controls'):t(stop===2?'Restore panel height':'Expand to full height')}
    accessibilityState={rideControl?{expanded:stop!==0}:undefined}
    accessibilityActions={[{name:'increment'},{name:'decrement'}]}
    onAccessibilityAction={e=>onChange(e.nativeEvent.actionName==='increment'?2:stop===2?1:0)}
    onPress={()=>onChange(next)} hitSlop={{top:12,bottom:11}}
    style={({pressed})=>[s.grip,dragSurface,pressed&&{opacity:.7}]}>
    <View style={[s.bar,{backgroundColor:p.muted}]}/>
  </Pressable>;
}
const s=StyleSheet.create({
  grip:{alignSelf:'center',height:21,width:96,justifyContent:'center',alignItems:'center'},
  bar:{height:4,width:38,borderRadius:2,opacity:.48},
});

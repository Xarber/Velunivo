// SPDX-License-Identifier: AGPL-3.0-only
import {requireNativeView,requireOptionalNativeModule} from 'expo';
import React,{useRef} from 'react';
import {Platform,Pressable,StyleSheet,View,type ViewProps,type ViewStyle} from 'react-native';
import {SheetStop} from '../core/sheetGesture';
import {wheelIdleMs,wheelStep} from '../core/sheetWheel';
import {t} from '../i18n/core';
import {usePalette} from './ui';

export const dragSurface=Platform.OS==='web'?{touchAction:'none',userSelect:'none',cursor:'grab'} as unknown as ViewStyle:undefined;

const nativeName='VelunivoAppearance';
type GripScrollEvent={nativeEvent:{deltaY:number}};
const support=Platform.OS==='web'?null:requireOptionalNativeModule<{supportsGripScroll?:boolean;supportsPanelScroll?:boolean}>(nativeName);
const NativeGripScroll=support?.supportsGripScroll
  ?requireNativeView<ViewProps&{panelScrollEnabled?:boolean;onGripScroll:(event:GripScrollEvent)=>void}>(nativeName):null;
export const NativePanelScroll=support?.supportsPanelScroll?NativeGripScroll:null;

export function SheetGrip({stop,onChange,rideControl=false}:{stop:SheetStop;onChange(stop:SheetStop):void;rideControl?:boolean}){
  const p=usePalette();
  const next=stop===2?1:2;
  const wheel=useRef({at:-Infinity,distance:0,advanced:false});
  function scrollGrip({nativeEvent:{deltaY}}:GripScrollEvent){
    const now=performance.now(),stroke=wheel.current;
    if(now-stroke.at>wheelIdleMs || deltaY*stroke.distance<0) {
      stroke.distance=0;
      stroke.advanced=false;
    }
    stroke.at=now;
    if(stroke.advanced)return;
    stroke.distance+=deltaY;
    const position=wheelStep(stop,stroke.distance);
    if(position!==stop){stroke.advanced=true;onChange(position);}
  }
  return <Pressable testID="explore-sheet-grip" accessibilityRole="button"
    accessibilityLabel={rideControl?t(stop===2?'Collapse ride controls':'Expand ride controls'):t(stop===2?'Restore panel height':'Expand to full height')}
    accessibilityState={rideControl?{expanded:stop!==0}:undefined}
    accessibilityActions={[{name:'increment'},{name:'decrement'}]}
    onAccessibilityAction={e=>onChange(e.nativeEvent.actionName==='increment'?2:stop===2?1:0)}
    onPress={()=>onChange(next)} hitSlop={{top:12,bottom:11}}
    style={({pressed})=>[s.grip,dragSurface,pressed&&{opacity:.7}]}>
    <View pointerEvents="none" style={[s.bar,{backgroundColor:p.muted}]}/>
    {NativeGripScroll&&!NativePanelScroll&&<NativeGripScroll style={StyleSheet.absoluteFill} accessible={false} onGripScroll={scrollGrip}/>}
  </Pressable>;
}
const s=StyleSheet.create({
  grip:{alignSelf:'center',height:21,width:96,justifyContent:'center',alignItems:'center'},
  bar:{height:4,width:38,borderRadius:2,opacity:.48},
});

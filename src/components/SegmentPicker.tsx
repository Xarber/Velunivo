// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useRef} from 'react';
import {Pressable,ScrollView,StyleSheet,View} from 'react-native';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {choiceInput} from './choiceInput';
import {motionProps,useReducedMotion} from './WebMotion';
import {usePalette} from './ui';

type Option<T>={key:T;title:string;literal?:boolean};

/** Intrinsic widths keep longer locales and larger type readable. Only move
 * the strip if a selection actually extends outside the visible region. */
export default function SegmentPicker<T extends string>({label,items,value,onSelect}:{
  label:string;items:readonly Option<T>[];value:T;onSelect(key:T):void;
}){
  const p=usePalette(),reduced=useReducedMotion();
  const scroll=useRef<ScrollView>(null);
  const viewport=useRef({width:0,x:0});
  const positions=useRef(new Map<T,{x:number;width:number}>());
  const follow=React.useCallback(()=>{
    const selected=positions.current.get(value);
    const {width,x}=viewport.current;
    if(!selected||!width)return;
    const start=selected.x-4;
    const end=selected.x+selected.width+4-width;
    const next=Math.max(0,Math.min(start,Math.max(x,end)));
    if(Math.abs(x-next)>1)scroll.current?.scrollTo({x:next,animated:!reduced});
  },[value,reduced]);
  useEffect(follow,[follow]);
  return <View style={[s.track,{backgroundColor:p.line}]} accessibilityRole="radiogroup" accessibilityLabel={t(label)}>
    <ScrollView horizontal ref={scroll} showsHorizontalScrollIndicator={false}
      contentContainerStyle={s.contents} scrollEventThrottle={32} keyboardShouldPersistTaps="handled"
      onLayout={({nativeEvent})=>{viewport.current.width=nativeEvent.layout.width;follow();}}
      onScroll={({nativeEvent})=>{viewport.current.x=nativeEvent.contentOffset.x;}}>
      {items.map(item=>{
        const active=item.key===value;
        const title=item.literal?item.title:t(item.title);
        return <Pressable key={item.key} accessibilityLabel={title} accessibilityRole="radio"
          {...motionProps('row')} accessibilityState={{checked:active}} {...choiceInput(active)}
          onLayout={({nativeEvent})=>{
            positions.current.set(item.key,nativeEvent.layout);
            if(active)follow();
          }}
          onPress={()=>{if(!active)onSelect(item.key);}}
          style={({pressed})=>[s.option,active&&[s.selected,{backgroundColor:p.card}],pressed&&{opacity:.74}]}>
          <Text translate={false} style={[s.label,{color:active?p.text:p.muted}]}>{title}</Text>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

const s=StyleSheet.create({
  track:{borderRadius:17,borderCurve:'continuous',overflow:'hidden'},
  contents:{padding:4,flexGrow:1},
  option:{flexGrow:1,minHeight:44,minWidth:54,paddingVertical:8,paddingHorizontal:10,
    justifyContent:'center',alignItems:'center',borderRadius:13,borderCurve:'continuous'},
  selected:{boxShadow:'0 1px 4px #0000001F'},
  label:{fontSize:14,fontWeight:'600',textAlign:'center'},
});

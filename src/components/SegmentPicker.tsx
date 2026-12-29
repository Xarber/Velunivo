// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useEffect,useRef,useState} from 'react';
import {Pressable,ScrollView,StyleSheet,View} from 'react-native';
import {moreSegments,revealSegment,segmentOverflow,type SegmentPosition} from '../core/segmentViewport';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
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
  const positions=useRef(new Map<T,SegmentPosition>());
  const [track,setTrack]=useState(0),[content,setContent]=useState(0);
  const [atEnd,setAtEnd]=useState(false);
  const pages=segmentOverflow(track,content);
  const follow=React.useCallback(()=>{
    const next=revealSegment(positions.current.get(value),viewport.current);
    if(next!==undefined)scroll.current?.scrollTo({x:next,animated:!reduced});
  },[value,reduced]);
  useEffect(follow,[follow]);
  useEffect(()=>{
    const active=new Set(items.map(item=>item.key));
    for(const key of positions.current.keys())if(!active.has(key))positions.current.delete(key);
  },[items]);
  const syncEnd=React.useCallback(()=>{
    const {x,width}=viewport.current;
    setAtEnd(content>0&&width>0&&x+width>=content-1);
  },[content]);
  useEffect(syncEnd,[syncEnd]);
  return <View style={[s.track,{backgroundColor:p.line}]} onLayout={({nativeEvent})=>setTrack(nativeEvent.layout.width)}>
    <ScrollView horizontal ref={scroll} showsHorizontalScrollIndicator={false} style={s.scroll}
      accessibilityRole="radiogroup" accessibilityLabel={t(label)}
      contentContainerStyle={s.contents} scrollEventThrottle={32} keyboardShouldPersistTaps="handled"
      onContentSizeChange={width=>setContent(width)}
      onLayout={({nativeEvent})=>{viewport.current.width=nativeEvent.layout.width;syncEnd();follow();}}
      onScroll={({nativeEvent})=>{viewport.current.x=nativeEvent.contentOffset.x;syncEnd();}}>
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
          style={({pressed})=>[s.option,track>0&&{maxWidth:Math.max(66,track-52)},
            active&&[s.selected,{backgroundColor:p.card}],pressed&&{opacity:.74}]}>
          <Text translate={false} style={[s.label,{color:active?p.text:p.muted}]}>{title}</Text>
        </Pressable>;
      })}
    </ScrollView>
    {pages&&<PressMotion accessibilityRole="button"
      accessibilityLabel={t(atEnd?'Show first options':'Show more options')}
      style={({pressed})=>[s.more,{backgroundColor:pressed?p.card:p.line}]}
      onPress={()=>{
        const x=moreSegments(content,viewport.current,positions.current.values());
        scroll.current?.scrollTo({x,animated:!reduced});
      }}>
      <View style={[s.divider,{backgroundColor:p.muted}]} />
      <Ionicons aria-hidden name={atEnd?'chevron-back':'chevron-forward'} size={18} color={p.accent}/>
    </PressMotion>}
  </View>;
}

const s=StyleSheet.create({
  track:{flexDirection:'row',borderRadius:17,borderCurve:'continuous',overflow:'hidden'},
  scroll:{flex:1,minWidth:0},
  more:{width:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  divider:{position:'absolute',left:0,width:StyleSheet.hairlineWidth,height:20,opacity:.35},
  contents:{padding:4,flexGrow:1},
  option:{flexGrow:1,minHeight:44,minWidth:54,paddingVertical:8,paddingHorizontal:10,
    justifyContent:'center',alignItems:'center',borderRadius:13,borderCurve:'continuous'},
  selected:{boxShadow:'0 1px 4px #0000001F'},
  label:{fontSize:14,fontWeight:'600',textAlign:'center'},
});

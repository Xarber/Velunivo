// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{memo,useMemo,useRef,useState} from 'react';
import {Image,Platform,Pressable,ScrollView,StyleSheet,View} from 'react-native';
import type {RideMemory} from '../core/memories';
import type {Coord,Route} from '../core/types';
import {previewCardWidth,previewGap,previewCount} from '../core/libraryPreview';
import {riderInitials} from '../groups/model';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import MapPreviewFrame from './MapPreviewFrame';
import {visibleCards} from '../core/previewWindow';
import {PreviewColumn} from './PreviewWindow';
import RoutePreview from './RoutePreview';
import PressMotion from './PressMotion';
import {motionProps} from './WebMotion';
import {usePalette} from './ui';

const previewHeight=124;
type Icon=keyof typeof Ionicons.glyphMap;
type Data={
  name:string;
  route?:Route;
  track?:Coord[];
  place?:Coord;
  bounds?:[number,number,number,number];
};
export type PreviewItem=Data&{
  id:string;detail:string;date?:string;action:string;icon:Icon;disabled?:boolean;onPress():void;
  riders?:RideMemory['riders'];
};

export const PreviewMap=memo(function PreviewMap({name,route,place,bounds,track}:Data){
  const p=usePalette();
  const path=useMemo<Route|undefined>(()=>route??(track && track.length>1 ? {
    id:name,name,kind:'track',source:'gpx',coordinates:track,steps:[],details:{},warnings:[],
  }:undefined),[name,route,track]);
  if(path)return <RoutePreview route={path} height={previewHeight}/>;
  if(!place&&!bounds)return <View style={[s.placeholder,{backgroundColor:p.line}]}>
    <Ionicons name="map-outline" size={30} color={p.muted}/>
  </View>;
  return <MapPreviewFrame label={name} height={previewHeight} place={place} bounds={bounds}/>;
});

export function Faces({riders}:{riders:RideMemory['riders']}){
  const p=usePalette();
  return <View style={s.faces} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {riders.slice(0,5).map((r,i)=><View key={r.id} style={[s.face,{marginStart:i?-8:0,borderColor:p.card,backgroundColor:p.line}]}>
      {r.photo?<Image source={{uri:r.photo}} style={{width:26,height:26}}/>:
        <Text translate={false} style={{color:p.text,fontSize:10,fontWeight:'700'}} maxFontSizeMultiplier={1.2}>{riderInitials(r.name)}</Text>}
    </View>)}
  </View>;
}

function Tile({item,width}:{item:PreviewItem;width:number}){
  const p=usePalette();
  const preview=<PreviewMap name={item.name} track={item.track} route={item.route} place={item.place} bounds={item.bounds}/>;
  const card=<PressMotion accessibilityRole="button" disabled={item.disabled}
    accessibilityLabel={Platform.OS==='web'?[item.name,item.date,item.detail,t(item.action)].filter(Boolean).join(' '):[t(item.action),item.name,item.date].filter(Boolean).join(' · ')} accessibilityHint={item.detail}
    accessibilityState={{disabled:!!item.disabled}} onPress={item.onPress}
    style={({pressed})=>[s.tile,{width,backgroundColor:pressed?p.line:p.card},Platform.OS==='web'&&{flex:1}]}>
    {Platform.OS==='web'?<View style={{height:previewHeight}}/>:preview}
    <View style={s.labels}>
      {!!item.riders?.length&&<Faces riders={item.riders}/>}
      <View style={s.titleRow}>
        <Text translate={false} numberOfLines={2} style={[s.name,{color:p.text}]}>{item.name}</Text>
        {!!item.date&&<Text translate={false} style={[s.date,{color:p.muted}]}>{item.date}</Text>}
      </View>
      {!!item.detail&&<Text translate={false} numberOfLines={2} style={[s.detail,{color:p.muted}]}>{item.detail}</Text>}
    </View>
    <View style={[s.action,{borderTopColor:p.line}]}>
      <Ionicons name={item.icon} size={17} color={item.disabled?p.muted:p.accent}/>
      <Text style={{flexShrink:1,fontSize:15,fontWeight:'600',color:item.disabled?p.muted:p.accent}}>{item.action}</Text>
    </View>
  </PressMotion>;
  // A web preview has its own interactive map credits. Keep them outside
  // the card button, letting all other taps through to the underlying card.
  if(Platform.OS!=='web')return card;
  return <View style={{width}}>
    {card}
    <View pointerEvents="box-none" style={{position:'absolute',top:9,left:9,right:9}}>{preview}</View>
  </View>;
}

export function LibraryPreview({title,count,open,items,width,fontScale,icon}:{
  title:string;count:number;open():void;items:PreviewItem[];width:number;fontScale:number;icon:Icon;
}){
  const p=usePalette();
  const cardWidth=previewCardWidth(width,count,fontScale);
  const all=count>previewCount;
  const scrollOffset=useRef(0);
  const [offset,setOffset]=useState(0);
  const columns=visibleCards(offset,cardWidth,width,previewGap);
  return <View style={{gap:6}}>
    <Pressable {...motionProps('row')} accessibilityRole="button" accessibilityLabel={Platform.OS==='web'&&all?t(title)+' '+t('Show All'):t(title)} onPress={open}
      style={({pressed})=>[s.heading,pressed&&{backgroundColor:p.line}]}>
      <Ionicons name={icon} color={p.accent} size={22}/>
      <Text style={{flex:1,color:p.text,fontSize:18,fontWeight:'700'}}>{title}</Text>
      {all&&<Text style={{color:p.accent,fontWeight:'600'}}>Show All</Text>}
      <Ionicons name="chevron-forward" size={17} color={all?p.accent:p.muted}/>
    </Pressable>
    {cardWidth>0&&<ScrollView horizontal showsHorizontalScrollIndicator={false} nestedScrollEnabled
      onMomentumScrollEnd={e=>setOffset(e.nativeEvent.contentOffset.x)}
      scrollEventThrottle={64} onScroll={Platform.OS==='web'?undefined:e=>{
        const next=e.nativeEvent.contentOffset.x;
        if(visibleCards(next,cardWidth,width,previewGap)!==visibleCards(scrollOffset.current,cardWidth,width,previewGap)){
          setOffset(next);
        }
        scrollOffset.current=next;
      }}
      snapToInterval={cardWidth+previewGap} decelerationRate="fast" contentContainerStyle={s.cards}>
      {items.map((item,i)=><PreviewColumn key={item.id} visible={Platform.OS==='web'||!!(columns&(1<<i))}>
        <Tile width={cardWidth} item={item}/>
      </PreviewColumn>)}
      {all&&<PressMotion accessibilityRole="button" accessibilityLabel={t('Show All')+' · '+t(title)} onPress={open}
          style={({pressed})=>[s.tile,s.more,{width:cardWidth,backgroundColor:pressed?p.line:p.card}]}>
        <Ionicons name="arrow-forward" size={32} color={p.accent}/>
        <Text style={{color:p.accent,fontWeight:'600'}}>Show All</Text>
      </PressMotion>}
    </ScrollView>}
  </View>;
}

const s=StyleSheet.create({
  heading:{flexDirection:'row',alignItems:'center',gap:8,minHeight:44,paddingHorizontal:5,borderRadius:12},
  cards:{gap:previewGap,alignItems:'stretch'},
  tile:{paddingTop:9,paddingHorizontal:9,borderRadius:21,borderCurve:'continuous'},
  labels:{paddingHorizontal:6,paddingVertical:12,gap:5},
  titleRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'baseline',columnGap:8,rowGap:4},
  name:{fontSize:16,fontWeight:'700',flexBasis:128,flexGrow:1,flexShrink:1},
  date:{fontSize:13,fontVariant:['tabular-nums']},
  detail:{fontSize:13,lineHeight:18,fontVariant:['tabular-nums']},
  action:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,minHeight:46,marginTop:'auto',borderTopWidth:StyleSheet.hairlineWidth,paddingVertical:10},
  more:{minHeight:180,alignItems:'center',justifyContent:'center',gap:8},
  placeholder:{height:previewHeight,borderRadius:15,alignItems:'center',justifyContent:'center'},
  faces:{flexDirection:'row',marginBottom:2},
  face:{width:30,height:30,borderRadius:15,borderWidth:2,alignItems:'center',justifyContent:'center',overflow:'hidden'},
});

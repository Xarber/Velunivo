// SPDX-License-Identifier: AGPL-3.0-only
import React,{useCallback,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,ScrollView,StyleSheet,View,useWindowDimensions,type LayoutChangeEvent} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {replayPanel,replayMapPadding} from '../core/replayLayout';
import type {ReplayClock} from '../services/useReplayClock';
import {t} from '../i18n/core';
import GlassSurface from './GlassSurface';
import ReplayTimeline from './ReplayTimeline';
import Text from './LocalizedText';
import {Button,IconButton,usePalette} from './ui';

export function useReplayLayout() {
  const insets=useSafeAreaInsets(),window=useWindowDimensions();
  const [size,measure]=useState<{width:number;height:number}>();
  const {width,height}=size??window;
  const [expanded,setExpanded]=useState(true);
  const [panelHeight,setPanel]=useState<number>();
  const panel=replayPanel(width,height,insets);
  const onLayout=useCallback(({nativeEvent:{layout:{width,height}}}:LayoutChangeEvent)=>{
    if(width>0&&height>0)measure(old=>old?.width===width&&old.height===height?old:{width,height});
  },[]);
  const onPanelLayout=useCallback(({nativeEvent:{layout:{height}}}:LayoutChangeEvent)=>{
    if(height>0)setPanel(old=>old&&Math.abs(old-height)<1?old:height);
  },[]);
  const covered=expanded?panel.expandedHeight:panelHeight??panel.expandedHeight;
  // Stable by geometry, not by player tick. Both map engines refit on padding changes.
  const padding=useMemo(()=>replayMapPadding(width,height,insets,covered),[width,height,insets,covered]);
  return {insets,expanded,setExpanded,panel,onLayout,onPanelLayout,padding};
}

type DockProps={
  title:string;clock:ReplayClock;layout:ReturnType<typeof useReplayLayout>;distance?:string;
  onBack():void;backLabel:string;controls?:React.ReactNode;children:React.ReactNode;
  loading?:boolean;error?:string;retry?():void;playbackMedia?:React.ReactNode;clipWidth?:number;
};
export default function ReplayDock({title,distance,clock,layout,onBack,backLabel,children,controls,playbackMedia,clipWidth=0,loading,error,retry}:DockProps) {
  const p=usePalette(),ref=useRef<ScrollView>(null);
  const {insets,panel,onPanelLayout,expanded,setExpanded}=layout;
  return <>
    <View pointerEvents="box-none" style={[s.back,{top:insets.top+12,left:insets.left+12,maxWidth:controls&&panel.headerTools?panel.headerWidth:panel.panelWidth}]}>
      <IconButton label={t(backLabel)} icon="chevron-back" onPress={onBack}/>
      <View style={[s.source,panel.compactTimeline&&s.shortSource,{backgroundColor:p.card}]}>
        {panel.compactTimeline&&<Text translate={false} numberOfLines={1} accessibilityRole="header" style={[s.shortTitle,{color:p.text}]}>{title}</Text>}
        <Text numberOfLines={1} style={[s.caption,panel.compactTimeline&&s.shortCaption,{color:panel.compactTimeline?p.muted:p.text}]}>Replay · recorded data</Text>
      </View>
      {panel.headerTools&&controls}
    </View>
    <GlassSurface expanded={expanded} onLayout={onPanelLayout} style={[s.panel,{
      left:insets.left+panel.margin,bottom:insets.bottom+12,width:panel.panelWidth,
      height:expanded?panel.expandedHeight:undefined,maxHeight:panel.maxHeight,
    }]}>
      <ScrollView ref={ref} style={s.scroll} contentContainerStyle={[s.contents,panel.compactTimeline&&s.tight]} keyboardShouldPersistTaps="handled">
        <View style={clipWidth&&expanded?s.transport:s.full}>
          <View style={clipWidth&&expanded?s.flex:s.full}>
            <ReplayTimeline clock={clock} title={title} compact={panel.compactTimeline}
              width={panel.panelWidth-28-(clipWidth&&expanded?clipWidth+10:0)} expanded={expanded} loading={loading}
              distance={distance} toggle={()=>{ref.current?.scrollTo({y:0,animated:false});setExpanded(v=>!v);}}/>
          </View>
          {playbackMedia&&<View aria-hidden={!expanded} pointerEvents={expanded?'auto':'none'}
            style={!expanded?s.hidden:clipWidth?{width:clipWidth}:s.full}>
            {playbackMedia}
          </View>}
        </View>
        {!panel.headerTools&&controls}
        {loading&&<ActivityIndicator accessibilityLabel={t('Loading replay')} color={p.accent}/>}
        {!!error&&<View style={{gap:8}}>
          <Text style={{color:p.dark?'#FFABA6':'#AC2822'}} accessibilityRole="alert">{error}</Text>
          {retry&&<Button title={t('Retry')} icon="refresh-outline" secondary onPress={retry}/>}
        </View>}
        {!loading&&!error&&!clock.duration&&<Text style={{color:p.muted}}>No playback data for this ride.</Text>}
        {children}
      </ScrollView>
    </GlassSurface>
  </>;
}

const s=StyleSheet.create({
  full:{gap:12},
  transport:{flexDirection:'row',alignItems:'center',gap:10},
  flex:{flex:1,minWidth:0},
  hidden:{position:'absolute',width:1,height:1,opacity:0,overflow:'hidden'},
  back:{position:'absolute',flexDirection:'row',alignItems:'center',gap:10},
  source:{flexShrink:1,minWidth:0,borderRadius:14,paddingHorizontal:12,paddingVertical:10,overflow:'hidden'},
  caption:{fontWeight:'700',fontSize:14},
  shortSource:{paddingVertical:4,justifyContent:'center',minHeight:44},
  shortTitle:{fontWeight:'700',fontSize:15},
  shortCaption:{fontSize:12,fontWeight:'500'},
  panel:{position:'absolute',borderRadius:26},
  scroll:{minHeight:0,flexShrink:1},
  contents:{padding:14,gap:12,paddingBottom:16},
  tight:{paddingTop:8,paddingBottom:8},
});

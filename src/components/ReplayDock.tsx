// SPDX-License-Identifier: AGPL-3.0-only
import React,{useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Platform,StyleSheet,View,useWindowDimensions,type LayoutChangeEvent} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {replayPanel,replayMapPadding,replayStop} from '../core/replayLayout';
import {exploreBottomInset} from '../core/adaptiveChrome';
import {sheetCommand,type SheetStop} from '../core/sheetGesture';
import type {ReplayClock} from '../services/useReplayClock';
import {t} from '../i18n/core';
import ExploreSheet,{SheetBody,SheetScroll} from './ExploreSheet';
import NativeTabSafeOverlay,{usesLiquidGlassTabs} from './NativeTabSafeOverlay';
import {dragSurface,SheetGrip} from './SheetGrip';
import {useRideSheet,useRideSheetStops} from './useRideSheet';
import ReplayTimeline from './ReplayTimeline';
import Text from './LocalizedText';
import {Button,IconButton,usePalette} from './ui';

export function useReplayLayout(screen:'ride-replay'|'memory-replay',focused:boolean) {
  const safe=useSafeAreaInsets(),window=useWindowDimensions();
  const bottom=exploreBottomInset(safe.bottom,usesLiquidGlassTabs(),false);
  const insets=useMemo(()=>({...safe,bottom}),[safe,bottom]);
  const [size,measure]=useState<{width:number;height:number}>();
  const {width,height}=size??window;
  const controller=useRideSheet(1);
  const panel=replayPanel(width,height,insets);
  const {visibleStop,snapSheet:move,target,props,twoStops}=useRideSheetStops(controller,{
    screen,minimum:Math.min(controller.headerHeight,panel.maxHeight),preferred:panel.expandedHeight,
    full:panel.maxHeight,floating:panel.side,disabled:!focused,
  });
  // Resizing cancels an in-flight spring. Carry an explicit button command
  // into the new geometry, but never commit a half-finished finger drag.
  const requested=useRef<SheetStop|null>(null);
  const {onSettle}=controller;
  const settle=useCallback((stop:SheetStop)=>{
    requested.current=null;
    onSettle(replayStop(stop,twoStops));
  },[onSettle,twoStops]);
  function snapSheet(next:SheetStop){
    // Interpret the command using the positions available at tap time.
    requested.current=replayStop(sheetCommand(next,visibleStop,twoStops),twoStops);
    move(next);
  }
  useLayoutEffect(()=>{
    if(requested.current!==null)settle(requested.current);
  },[panel.maxHeight,panel.side,settle]);
  const onLayout=useCallback(({nativeEvent:{layout:{width,height}}}:LayoutChangeEvent)=>{
    if(width>0&&height>0)measure(old=>old?.width===width&&old.height===height?old:{width,height});
  },[]);
  // Refit once at a stop, never on a playback tick or a finger sample.
  const covered=!panel.side&&visibleStop===2&&!controller.tracking;
  const reserved=visibleStop===2?Math.min(target,panel.expandedHeight):target;
  const padding=useMemo(()=>replayMapPadding(width,height,insets,reserved),[width,height,insets,reserved]);
  return {insets,panel,width,onLayout,padding,covered,expanded:controller.expandedPanel,
    memory:screen==='memory-replay',fontScale:window.fontScale,
    visibleStop,snapSheet,props:{...props,onSettle:settle},setHeaderHeight:controller.setHeaderHeight};
}

// Keep the map and its camera alive under the phone's full sheet, but
// remove the covered controls from keyboard and screen-reader navigation.
export function ReplayMapLayer({covered,children}:{covered:boolean;children:React.ReactNode}){
  return <View style={s.map} {...(Platform.OS==='web'?{inert:covered}:{})} aria-hidden={covered}
    accessibilityElementsHidden={covered} importantForAccessibility={covered?'no-hide-descendants':'auto'}>
    {children}
  </View>;
}

type DockProps={
  title:string;clock:ReplayClock;layout:ReturnType<typeof useReplayLayout>;distance?:string;
  onBack():void;backLabel:string;controls?:React.ReactNode;children:React.ReactNode;
  loading?:boolean;error?:string;retry?():void;playbackMedia?:React.ReactNode;clipWidth?:number;scrollMedia?:boolean;
};
export default function ReplayDock({title,distance,clock,layout,onBack,backLabel,children,controls,playbackMedia,clipWidth=0,scrollMedia=false,loading,error,retry}:DockProps) {
  const p=usePalette();
  const {insets,panel,width,visibleStop,snapSheet,props,expanded,setHeaderHeight}=layout;
  const {compactTimeline:compact,inlineTime}=panel;
  const backWidth=layout.memory?panel.memoryHeaderWidth:controls&&panel.headerTools?panel.headerWidth:panel.panelWidth;
  const captionLines=layout.memory&&!compact&&layout.fontScale<=1.15?2:1;
  const open=visibleStop!==0;
  const gutter=compact?8:14;
  const sideClip=expanded?clipWidth:0;
  const [mediaHeight,setMediaHeight]=useState(0);
  const stacked=!!playbackMedia&&expanded&&!sideClip&&!scrollMedia;
  const transportWidth=panel.panelWidth-2*gutter-(sideClip?sideClip+10:0);
  // The map stays edge to edge. Anchor every sheet stop above the native
  // tabs and accessory. frame.insetBottom only extends the full-sheet fill.
  return <NativeTabSafeOverlay bottomInset={insets.bottom}>
    <ExploreSheet {...props} frame={{floating:panel.side,left:insets.left+panel.margin,width:panel.panelWidth,
      screenWidth:width,top:panel.top,bottom:panel.bottom,insetBottom:insets.bottom}}
      grabHeight={props.minimum+(stacked?mediaHeight:0)} allowPull={expanded}>
      <SheetBody>
        <View style={[s.head,dragSurface]} testID="replay-transport" onLayout={e=>setHeaderHeight(e.nativeEvent.layout.height)}>
          <SheetGrip stop={visibleStop} onChange={snapSheet}/>
          <View style={{paddingHorizontal:gutter,paddingBottom:compact?6:12,paddingRight:gutter+(sideClip?sideClip+10:0)}}>
            <ReplayTimeline clock={clock} title={title} compact={compact} inlineTime={inlineTime}
              width={transportWidth} expanded={open} loading={loading} distance={distance}
              toggle={()=>snapSheet(open?0:1)}/>
          </View>
        </View>
        {playbackMedia&&!scrollMedia&&<View aria-hidden={!expanded} pointerEvents={expanded?'auto':'none'}
          onLayout={stacked?e=>setMediaHeight(e.nativeEvent.layout.height):undefined}
          style={!expanded?s.hidden:sideClip?[s.inlineClip,{right:gutter,width:sideClip}]:s.clip}>
          {playbackMedia}
        </View>}
        {(expanded||scrollMedia)&&<SheetScroll style={s.scroll} contentContainerStyle={[s.contents,compact&&s.tight]}
          aria-hidden={!expanded} pointerEvents={expanded?'auto':'none'}
          keyboardShouldPersistTaps="handled">
          {scrollMedia&&playbackMedia}
          {expanded&&<>
            {!panel.headerTools&&controls}
            {loading&&<ActivityIndicator accessibilityLabel={t('Loading replay')} color={p.accent}/>}
            {!!error&&<View style={{gap:8}}>
              <Text style={{color:p.dark?'#FFABA6':'#AC2822'}} accessibilityRole="alert">{error}</Text>
              {retry&&<Button title={t('Retry')} icon="refresh-outline" secondary onPress={retry}/>}
            </View>}
            {!loading&&!error&&!clock.duration&&<Text style={{color:p.muted}}>No playback data for this ride.</Text>}
            {children}
          </>}
        </SheetScroll>}
      </SheetBody>
    </ExploreSheet>
    <View pointerEvents="box-none" style={[s.back,{top:insets.top+12,left:insets.left+12,maxWidth:backWidth}]}>
      <IconButton label={t(backLabel)} icon="chevron-back" onPress={onBack}/>
      <View style={[s.source,compact&&s.shortSource,{backgroundColor:p.card}]}>
        {compact&&<Text translate={false} numberOfLines={1} accessibilityRole="header" style={[s.shortTitle,{color:p.text}]}>{title}</Text>}
        <Text numberOfLines={captionLines} style={[s.caption,compact&&s.shortCaption,{color:compact?p.muted:p.text}]}
          translate={compact&&distance?false:undefined}>{compact&&distance?`${t('Replay')} · ${distance}`:'Replay · recorded data'}</Text>
      </View>
      {panel.headerTools&&controls}
    </View>
  </NativeTabSafeOverlay>;
}

const s=StyleSheet.create({
  map:{flex:1},
  head:{flexShrink:0},
  inlineClip:{position:'absolute',top:20,height:140,justifyContent:'center'},
  clip:{paddingHorizontal:14,paddingBottom:8},
  hidden:{position:'absolute',width:1,height:1,opacity:0,overflow:'hidden'},
  back:{position:'absolute',flexDirection:'row',alignItems:'center',gap:10},
  source:{flexShrink:1,minWidth:0,borderRadius:14,paddingHorizontal:12,paddingVertical:10,overflow:'hidden'},
  caption:{fontWeight:'700',fontSize:14},
  shortSource:{paddingVertical:4,justifyContent:'center',minHeight:44},
  shortTitle:{fontWeight:'700',fontSize:15},
  shortCaption:{fontSize:12,fontWeight:'500'},
  scroll:{flex:1,minHeight:0},
  contents:{paddingHorizontal:14,gap:12,paddingBottom:16,paddingTop:2},
  tight:{paddingHorizontal:10,gap:8,paddingBottom:8},
});

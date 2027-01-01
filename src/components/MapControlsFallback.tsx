import {SatelliteButton} from './MapDisplayTools';
import {useMapOverlayBottom} from './NativeTabSafeOverlay';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import React from 'react';
import {Platform, View, useWindowDimensions} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import GlassSurface from './GlassSurface';
import PressMotion from './PressMotion';
import { usePalette } from './ui';
export default function MapControlsFallback({top,rowTop,right=12,follow,compass,tilted,resume,toggleCompass,toggleTilt,overview=false,onOverview,onSearch,onSettings,inline=false,webCompass=false,dockRight=false}:{inline?:boolean;dockRight?:boolean;webCompass?:boolean;top:number;rowTop?:number;right?:number;follow:boolean;compass:boolean;tilted:boolean;resume():void;toggleCompass():void;toggleTilt():void;overview?:boolean;onOverview?():void;onSearch?():void;onSettings?():void}) {
 const {width,height}=useWindowDimensions(),insets=useSafeAreaInsets(),bottom=useMapOverlayBottom(),horizontal=inline||rowTop!==undefined||width>height,p=usePalette(),control={width:44,height:44,alignItems:'center' as const,justifyContent:'center' as const};
 const canRotate = Platform.OS !== 'web' || (webCompass && typeof window !== 'undefined' && window.isSecureContext &&
   'DeviceOrientationEvent' in window && window.navigator.maxTouchPoints > 0);
 const dock=dockRight?{right,bottom:bottom+8}:{left:insets.left+24,bottom:bottom+4};
 return <GlassSurface interactive style={{...(inline?{alignSelf:'center' as const,flexDirection:'row' as const}:{position:'absolute' as const,...(horizontal?{...(rowTop===undefined?dock:{right,top:rowTop}),flexDirection:'row' as const}:{right,top:Math.min(top,Math.max(insets.top+12,height-insets.bottom-260)),width:50})}),borderRadius:23,padding:3,gap:2,alignItems:'center',boxShadow:'0 3px 16px #00000020'}}>
  {onSearch&&<><PressMotion accessibilityRole="button" accessibilityLabel={t('Plan a ride')} onPress={onSearch} style={control}><Ionicons name="search" size={24} color={p.accent}/></PressMotion><View style={{height:horizontal?24:1,width:horizontal?1:26,backgroundColor:p.line}}/></>}
  {onSettings&&<><PressMotion accessibilityRole="button" accessibilityLabel={t('Settings')} onPress={onSettings} style={control}><Ionicons name="settings-outline" size={24} color={p.accent}/></PressMotion><View style={{height:horizontal?24:1,width:horizontal?1:26,backgroundColor:p.line}}/></>}
  <PressMotion accessibilityRole="button" accessibilityLabel={t(overview?'Return to navigation':!follow?'Follow current location':!canRotate?'Follow travel direction':compass?'Use travel direction':'Use device compass')} accessibilityState={{selected:canRotate && compass && follow}} onPress={()=>{if(!follow || overview)resume();else if(canRotate)toggleCompass();else resume();}} style={control}><Ionicons name={compass && canRotate?'compass-outline':'navigate'} size={25} color="#287CF5" style={compass && canRotate?undefined:{transform:[{rotate:'-45deg'}]}} /></PressMotion>
  <View style={{height:horizontal?24:1,width:horizontal?1:26,backgroundColor:p.line}} />
  <PressMotion accessibilityRole="button" accessibilityLabel={t(tilted?'Use flat map':'Use 3D tilted map')} accessibilityState={{selected:tilted}} onPress={toggleTilt} style={control}><Text maxFontSizeMultiplier={1.25} style={{color:'#287CF5',fontSize:17,fontWeight:'800'}}>{tilted?'2D':'3D'}</Text></PressMotion>
  <View style={{height:horizontal?24:1,width:horizontal?1:26,backgroundColor:p.line}}/><SatelliteButton/>
  {onOverview && <><View style={{height:horizontal?24:1,width:horizontal?1:26,backgroundColor:p.line}} /><PressMotion accessibilityRole="button" accessibilityLabel={t(overview?'Return to navigation':'Show full route')} onPress={overview?resume:onOverview} style={control}><Ionicons name={overview?'navigate-outline':'expand-outline'} size={23} color="#287CF5" /></PressMotion></>}
 </GlassSurface>;
}

// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {Platform,StyleSheet,View} from 'react-native';
import {GlassView,isGlassEffectAPIAvailable,isLiquidGlassAvailable} from 'expo-glass-effect';
import {BlurView} from 'expo-blur';
import Animated,{useAnimatedStyle} from 'react-native-reanimated';
import {useReducedTransparency} from './GlassSurface';
import {usePalette} from './ui';
import {weatherTiming,type WeatherGlassProps} from './weatherMotion';

const Liquid=Animated.createAnimatedComponent(GlassView);

// This is the single, out-of-flow background for BOTH states. Only the
// material changes size. The logo, text and hourly strip lay out separately.
// GlassView must never inherit an opacity transition from an ancestor.
export default function WeatherGlass({compact,panel,progress,reduced,expanded,blurTarget}:WeatherGlassProps){
  const {dark,card}=usePalette();
  const opaque=useReducedTransparency();
  const shape=useAnimatedStyle(()=>{
    const portion=reduced?Number(expanded):progress.get();
    return {
      width:compact.width+(panel.width-compact.width)*portion,
      height:compact.height+(panel.height-compact.height)*portion,
      borderRadius:weatherTiming.pillRadius+(weatherTiming.panelRadius-weatherTiming.pillRadius)*portion,
    };
  });
  const base=[styles.layer,shape];
  if(Platform.OS==='ios' && !opaque && isGlassEffectAPIAvailable() && isLiquidGlassAvailable()){
    return <Liquid pointerEvents="none" style={base} glassEffectStyle="regular"
      colorScheme={dark?'dark':'light'} tintColor={dark?'#12273238':'#FFFFFF29'}/>;
  }
  const android=Platform.OS==='android' && Number(Platform.Version)>=31;
  const frost=!opaque && (Platform.OS==='ios'||android);
  return <Animated.View pointerEvents="none" style={[...base,styles.rim,{
    borderColor:dark?'#FFFFFF35':'#FFFFFFB0',backgroundColor:frost?'transparent':card,
  }]}>
    {frost && <BlurView tint={dark?'dark':'light'} intensity={80} style={StyleSheet.absoluteFill}
      {...(android?{blurTarget,blurMethod:'dimezisBlurViewSdk31Plus' as const}:{})}/>}
    {frost && <View style={[StyleSheet.absoluteFill,{backgroundColor:dark?'#0B202A66':'#FFFFFF60'}]}/>}
  </Animated.View>;
}
const styles=StyleSheet.create({
  layer:{position:'absolute',top:0,left:0},
  rim:{borderWidth:1,overflow:'hidden'},
});

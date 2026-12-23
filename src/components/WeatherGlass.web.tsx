// SPDX-License-Identifier: AGPL-3.0-only
import React,{useSyncExternalStore} from 'react';
import {View,type ViewStyle} from 'react-native';
import {usePalette} from './ui';
import {weatherTiming,type WeatherGlassProps} from './weatherMotion';

const query='(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';
function subscribe(listener:()=>void){
  const media=window.matchMedia(query);
  media.addEventListener('change',listener);
  return ()=>media.removeEventListener('change',listener);
}
function solid(){
  return window.matchMedia(query).matches ||
    !(CSS.supports('backdrop-filter','blur(1px)')||CSS.supports('-webkit-backdrop-filter','blur(1px)'));
}

// A CSS clip keeps the backdrop at its original scale, including during
// reversals. The material itself stays mounted when the forecast closes.
export default function WeatherGlass({compact,panel,expanded,reduced}:WeatherGlassProps){
  const {dark,card}=usePalette();
  const opaque=useSyncExternalStore(subscribe,solid,()=>true);
  const inset=expanded?'0 0 0 0':'0 calc(100% - '+compact.width+'px) calc(100% - '+compact.height+'px) 0';
  const radius=expanded?weatherTiming.panelRadius:weatherTiming.pillRadius;
  const time=expanded?weatherTiming.enter:weatherTiming.exit;
  const filter=opaque?'none':'blur(24px) saturate(165%)';
  const style={
    position:'absolute',left:0,top:0,
    width:Math.max(panel.width,compact.width),height:Math.max(panel.height,compact.height),
    backdropFilter:filter,WebkitBackdropFilter:filter,
    clipPath:'inset('+inset+' round '+radius+'px)',
    transitionProperty:'clip-path',transitionDuration:reduced?'0ms':time+'ms',
    transitionTimingFunction:'cubic-bezier('+weatherTiming.curve.join(',')+')',
    backgroundColor:opaque?card:dark?'rgba(10,30,40,.67)':'rgba(248,253,255,.72)',
  } as ViewStyle;
  return <View pointerEvents="none" style={style}/>;
}

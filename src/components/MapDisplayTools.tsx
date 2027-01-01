// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import {useCallback} from 'react';
import {View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useStore} from '../services/store';
import {t} from '../i18n/core';
import PressMotion from './PressMotion';
import GlassSurface from './GlassSurface';
import {usePalette} from './ui';

export function useSatelliteAction(){
  const {navigationOptions:{satellite},updateNavigationOptions}=useStore();
  const toggle=useCallback(()=>updateNavigationOptions({satellite:!satellite}),[satellite,updateNavigationOptions]);
  return {satellite,toggle,label:t(satellite?'Use street map':'Use satellite map'),
    symbol:satellite?'map.fill':'globe.americas'};
}
const button={width:44,height:44,alignItems:'center' as const,justifyContent:'center' as const};
export function SatelliteButton(){
  const {satellite,toggle,label}=useSatelliteAction(),p=usePalette();
  return <PressMotion accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{selected:satellite}} onPress={toggle} style={button}>
    <Ionicons name={satellite?'map':'earth-outline'} size={23} color={p.accent}/>
  </PressMotion>;
}

// Small maps and pickers have no navigation toolbar of their own.
export default function MapDisplayTools({top,right,tilted,allowTilt}:{top?:number;right?:number;tilted:boolean;allowTilt:boolean}){
  const {updateNavigationOptions}=useStore(),p=usePalette(),insets=useSafeAreaInsets();
  return <GlassSurface interactive style={{position:'absolute',top:top??insets.top+76,
    right:right??(top===undefined?insets.right+14:12),alignItems:'center',flexDirection:'row',
    borderRadius:23,padding:2,boxShadow:'0 2px 12px #00000022'}}>
    {allowTilt&&<>
      <PressMotion accessibilityRole="button" accessibilityLabel={t(tilted?'Use flat map':'Use 3D tilted map')}
        accessibilityState={{selected:tilted}} onPress={()=>updateNavigationOptions({tilted:!tilted})} style={button}>
        <Ionicons name={tilted?'square-outline':'cube-outline'} size={22} color={p.accent}/>
      </PressMotion>
      <View style={{width:1,height:23,backgroundColor:p.line}}/>
    </>}
    <SatelliteButton/>
  </GlassSurface>;
}

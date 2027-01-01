import React,{createContext,useContext} from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';

export function usesLiquidGlassTabs() {
  return Platform.OS === 'ios' && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
}

const OverlayContext=createContext(false);
export const BottomInsetApplied=OverlayContext.Provider;
/** Overlay children already have the home-indicator inset removed. */
export function useMapOverlayBottom(){const inset=useSafeAreaInsets();return useContext(OverlayContext)?0:inset.bottom;}

// The system safe area includes the native tab bar. Keep the map full-screen,
// but position controls within the remaining area without hardcoded bar heights.
export default function NativeTabSafeOverlay({children,onHeight,bottomInset}:{
  children:React.ReactNode;
  onHeight?(height:number):void;
  bottomInset?:number;
}) {
  const insets=useSafeAreaInsets();
  return <View pointerEvents="box-none" style={[StyleSheet.absoluteFill,{paddingBottom:bottomInset??insets.bottom}]}>
    <View pointerEvents="box-none" style={{flex:1,minHeight:0}}
      onLayout={onHeight?event=>onHeight(event.nativeEvent.layout.height):undefined}>
      <OverlayContext.Provider value>{children}</OverlayContext.Provider>
    </View>
  </View>;
}

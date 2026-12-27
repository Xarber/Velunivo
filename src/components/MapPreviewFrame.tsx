// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {View} from 'react-native';
import {useIsFocused} from 'expo-router';
import {usePalette} from './ui';

export type PreviewProps={height:number;label:string;children:React.ReactNode};
export default function MapPreviewFrame({height,label,children}:PreviewProps){
  const focused=useIsFocused();
  const p=usePalette();
  return <View accessibilityLabel={label} pointerEvents="none"
    style={{height,backgroundColor:p.line,overflow:'hidden',borderRadius:15}}>
    {focused && children}
  </View>;
}

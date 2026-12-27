// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {View} from 'react-native';
import {usePalette} from './ui';

/** Rounded, discrete progress. Labels and counts live outside the bar so
 * both remain readable in every accent and at larger type sizes. */
export default function ProgressTrack({label,ratio,thin=false}:{label:string;ratio:number;thin?:boolean}){
  const p=usePalette();
  const fraction=Math.min(1,Math.max(0,Number.isFinite(ratio)?ratio:0));
  const value=Math.round(fraction*100);
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}
    accessibilityValue={{min:0,max:100,now:value}}
    style={{height:thin?5:8,borderRadius:6,backgroundColor:p.line,overflow:'hidden'}}>
    <View style={{flex:1,borderRadius:6,backgroundColor:p.accent,width:`${100*fraction}%`}}/>
  </View>;
}

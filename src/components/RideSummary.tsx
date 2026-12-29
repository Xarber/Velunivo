// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {StyleSheet,View} from 'react-native';
import {countText,t} from '../i18n/core';
import {distanceLeft} from '../core/rideView';
import Text from './LocalizedText';
import {usePalette} from './ui';

type Icon=keyof typeof Ionicons.glyphMap;
type Metric={label:string;value:string;icon:Icon};
export function elapsedLabel(seconds:number){
  if(seconds<=0)return '—';
  const hours=Math.floor(seconds/3600),mins=Math.floor(seconds%3600/60);
  return (hours?hours+' h ':'')+(hours||mins?mins:'<1')+' '+t('min');
}
export function RideSummary({meters,count,unit,metrics}:{
  meters:number;count:number;unit:'km'|'mi';metrics:readonly Metric[];
}){
  const p=usePalette();
  const distance=distanceLeft(meters,unit);
  return <View style={[s.card,{backgroundColor:p.card}]}>
    <View style={s.top}>
      <View style={{gap:4,flexShrink:1}}>
        <Text style={{color:p.muted,fontWeight:'500'}}>Travelled</Text>
        <Text translate={false} style={[s.total,{color:p.text}]}>{distance.slice(0,-unit.length)}
          <Text translate={false} style={[s.units,{color:p.accent}]}>{unit}</Text>
        </Text>
      </View>
      <View style={[s.count,{backgroundColor:p.accent+(p.dark?'1C':'10')}]}>
        <Ionicons aria-hidden name="bicycle-outline" color={p.accent} size={19}/>
        <Text style={[s.countLabel,{color:p.text}]}>{count===1?t('1 ride'):countText('{count} rides',count)}</Text>
      </View>
    </View>
    <View style={[s.grid,{borderColor:p.line}]}>
      {metrics.map(m=><RideMetric key={m.label} {...m}/>)}
    </View>
  </View>;
}

export const RideMetric=React.memo(function RideMetric({icon,label,value,card}:Metric&{card?:boolean}){
  const p=usePalette();
  return <View style={[s.cell,card&&s.metric,card&&{backgroundColor:p.card}]}
    accessible accessibilityLabel={t(label)+' · '+value}>
    <View style={s.caption}>
      <Ionicons aria-hidden name={icon} size={16} color={p.accent}/>
      <Text style={{fontWeight:'500',color:p.muted,fontSize:13,flexShrink:1}}>{label}</Text>
    </View>
    <Text translate={false} style={[s.value,{color:p.text,marginTop:'auto'}]}>{value}</Text>
  </View>;
});

const s=StyleSheet.create({
  metric:{minWidth:125,flexBasis:'44%',padding:12,borderRadius:16},
  card:{padding:18,gap:16,borderRadius:24,borderCurve:'continuous'},
  top:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:10},
  total:{fontWeight:'700',fontSize:36,letterSpacing:-1.1,fontVariant:['tabular-nums']},
  units:{fontWeight:'600',fontSize:21,letterSpacing:-.35},
  count:{paddingHorizontal:11,paddingVertical:7,borderRadius:16,flexDirection:'row',gap:7,alignItems:'center',maxWidth:'100%'},
  countLabel:{fontSize:14,fontWeight:'600',flexShrink:1},
  grid:{flexDirection:'row',flexWrap:'wrap',borderTopWidth:StyleSheet.hairlineWidth,paddingTop:16,columnGap:12,rowGap:18},
  cell:{flexBasis:120,minWidth:0,maxWidth:'100%',flexGrow:1,gap:5},
  caption:{flexDirection:'row',alignItems:'center',gap:6},
  value:{fontSize:20,fontWeight:'600',letterSpacing:-.4,fontVariant:['tabular-nums']},
});

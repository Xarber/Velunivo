// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {View} from 'react-native';
import type {SpeedDisplay,SpeedValue} from '../core/rideSpeed';
import {displaySpeed} from '../core/rideView';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {usePalette} from './ui';

type Props={speeds:SpeedDisplay;unit:'km'|'mi';limit:number;replay?:boolean;simulation?:boolean};
export default function SpeedReadout({speeds,unit,limit,replay,simulation}:Props){
  const p=usePalette(),u=unit==='mi'?'mph':'km/h';
  const column=(source:SpeedValue['source'],speed?:SpeedValue,secondary=false)=>{
    const value=speed?displaySpeed(speed.kmh,unit).toFixed(0):'—';
    const title=source==='dashboard'?t('Dashboard'):t('GPS');
    const status=replay?t('Replay'):simulation||speed?.demo?t('Demo'):'';
    return <View accessible accessibilityLabel={[status,title,speed?value+' '+u:t('No reading'),speed?.estimated?t('Estimated'):''].filter(Boolean).join(' ')}
      style={{width:speeds.secondarySource?66:76,alignItems:'center',paddingHorizontal:3}}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{color:p.muted,fontSize:11,fontWeight:'600'}}>{title}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{color:speed&&speed.kmh>limit+1?'#E97C65':p.text,fontSize:30,fontWeight:secondary?'600':'800',fontVariant:['tabular-nums']}}>{value}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{color:p.muted,fontSize:10}}>{status?status+' · ':''}{u}</Text>
      {speed?.estimated&&<Text numberOfLines={1} adjustsFontSizeToFit style={{color:p.dark?'#F4C956':'#805300',fontSize:10,fontWeight:'700'}}>Estimated</Text>}
    </View>;
  };
  return <View pointerEvents="none" style={{flexDirection:'row',borderRadius:18,backgroundColor:p.card,paddingVertical:8,paddingHorizontal:5,boxShadow:'0 3px 12px #00000030'}}>
    {column(speeds.primarySource,speeds.primary)}
    {speeds.secondarySource&&<><View style={{width:1,marginVertical:3,backgroundColor:p.line}}/>{column(speeds.secondarySource,speeds.secondary,true)}</>}
  </View>;
}

// SPDX-License-Identifier: AGPL-3.0-only
import React,{useMemo,useState} from 'react';
import {router} from 'expo-router';
import {View} from 'react-native';
import type {RecordedRide} from '../core/recordings';
import {hasRideInsights,rideInsights} from '../core/rideInsights';
import {distanceLeft,displaySpeed} from '../core/rideView';
import {countText,t} from '../i18n/core';
import Text from './LocalizedText';
import {InlineAction} from './InsetRows';
import MotionView from './MotionView';
import {elapsedLabel,RideSummary} from './RideSummary';
import {Button,styles,usePalette} from './ui';

type Props={rides:RecordedRide[];unit:'km'|'mi';details?:boolean};

export default function RideInsights({rides,unit,details=false}:Props){
  const show=useMemo(()=>details||hasRideInsights(rides),[details,rides]);
  if(!show)return null;
  if(!details)return <Button title={t('Ride insights')} icon="stats-chart-outline" secondary onPress={()=>router.push('/offline/insights')}/>;
  return <Summary rides={rides} unit={unit}/>;
}

function Summary({rides,unit}:Props){
  const p=usePalette();
  const [more,setMore]=useState(false);
  const insights=useMemo(()=>rideInsights(rides),[rides]);
  if(!insights)return null;
  const speed=(kmh:number)=>displaySpeed(kmh,unit).toFixed(1)+' '+(unit==='mi'?'mph':'km/h');
  return <View style={{gap:6}}>
    <RideSummary count={insights.count} meters={insights.meters} unit={unit} metrics={[
      {label:'Typical trip',value:distanceLeft(insights.averageMeters,unit),icon:'navigate-outline'},
      {label:'Longest trip',value:distanceLeft(insights.longestMeters,unit),icon:'flag-outline'},
      {label:'Overall pace',value:speed(insights.overallSpeedKmh),icon:'speedometer-outline'},
      {label:'Trip time',value:elapsedLabel(insights.seconds),icon:'time-outline'},
    ]}/>
    <InlineAction title="Pace by vehicle" icon="speedometer-outline" expanded={more} onPress={()=>setMore(v=>!v)}/>
    {more&&<MotionView style={[styles.card,{backgroundColor:p.card}]}>
      {insights.vehicles.map(v=><View key={v.id} style={{flexDirection:'row',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <View style={{flexGrow:1,flexShrink:1,gap:3}}>
          <Text translate={false} style={{color:p.text,fontSize:16,fontWeight:'600'}}>{v.name}</Text>
          <Text style={{color:p.muted}}>{countText('{count} rides',v.count)}</Text>
        </View>
        <Text translate={false} style={{color:p.text,fontWeight:'600'}}>{speed(v.typicalSpeedKmh)}</Text>
      </View>)}
      {!insights.vehicles.length && <Text style={{color:p.text}}>Complete three rides on one vehicle to compare pace.</Text>}
      <Text style={{color:p.muted,fontSize:14,lineHeight:20}}>Measured from precise GPS fixes and elapsed ride time, including stops. Gaps and poor GPS can undercount distance. With three qualifying rides on the same vehicle and speed cap, learned ETA uses its observed stop-inclusive pace. Disable it in Settings. Your speed limits stay unchanged.</Text>
    </MotionView>}
  </View>;
}

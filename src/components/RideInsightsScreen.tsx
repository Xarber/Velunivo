// SPDX-License-Identifier: AGPL-3.0-only
import React,{useMemo,useState} from 'react';
import {ActivityIndicator,ScrollView,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {rideInsightTrends} from '../core/rideInsightTrends';
import {contributesToInsights} from '../core/rideInsights';
import {t} from '../i18n/core';
import {goBack} from '../services/navigation';
import {useStore} from '../services/store';
import {useRideSummaries} from '../services/useCollection';
import Text from './LocalizedText';
import SegmentPicker from './SegmentPicker';
import RideInsights from './RideInsights';
import TelemetryChart from './TelemetryChart';
import {IconButton,usePalette,styles} from './ui';

export default function RideInsightsScreen(){
  const p=usePalette(),{navigationOptions:{unit}}=useStore();
  const {items:rides,loaded,failed}=useRideSummaries();
  const [vehicle,setVehicle]=useState('');
  const vehicles=useMemo(()=>{
    const choices=new Map<string,string>();
    for(const r of rides){
      if(contributesToInsights(r)&&!choices.has(r.vehicle.id))choices.set(r.vehicle.id,r.vehicle.name);
    }
    return [{key:'',title:'All vehicles'},...Array.from(choices,([key,title])=>({key,title,literal:true}))];
  },[rides]);
  const active=vehicles.some(v=>v.key===vehicle)?vehicle:'';
  const filtered=useMemo(()=>active?rides.filter(r=>r.vehicle.id===active):rides,[active,rides]);
  const points=useMemo(()=>rideInsightTrends(filtered),[filtered]);
  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:p.bg}}>
    <ScrollView contentContainerStyle={{padding:18,paddingBottom:110,gap:16,width:'100%',maxWidth:720,alignSelf:'center'}}>
      <View style={{flexDirection:'row',gap:12,alignItems:'center'}}>
        <IconButton label={t('Back')} icon="chevron-back" onPress={()=>goBack('/offline/rides')}/>
        <Text accessibilityRole="header" style={[styles.title,{color:p.text,flex:1}]}>Ride insights</Text>
      </View>
      {failed&&<Text accessibilityRole="alert" style={{color:p.text}}>Could not read ride analytics.</Text>}
      {!loaded&&!failed&&<ActivityIndicator color={p.accent}/>}
      {loaded&&<>
        {vehicles.length>2 && <SegmentPicker label="Vehicles" items={vehicles} value={active} onSelect={setVehicle}/>}
        <RideInsights rides={filtered} unit={unit} details/>
        {points.length<2?<Text style={{color:p.muted}}>Record at least two rides to see trends.</Text>:
          <Trends key={active} points={points} unit={unit}/>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

// Updating the cursor only re-renders the charts. Reuse prepared history and
// match a selection to its original point if another ride arrives.
function Trends({points,unit}:{points:ReturnType<typeof rideInsightTrends>;unit:'km'|'mi'}){
  const p=usePalette();
  const [cursor,setCursor]=useState<{at:number;index:number}|null>(null);
  const selected=cursor&&points[cursor.index]?.at===cursor.at?cursor.index:null;
  const scale=unit==='mi'?1/1.609344:1;
  const common={points,selected,maxGap:Infinity,onSelect:(index:number)=>{
    if(points[index])setCursor({at:points[index].at,index});
  }};
  return <>
    <View style={{gap:6,paddingHorizontal:4}}>
      <Text accessibilityRole="header" style={{color:p.text,fontSize:20,fontWeight:'700'}}>Values over time</Text>
      <Text style={{color:p.muted,fontSize:13,lineHeight:19}}>Choose a ride on any chart to see its values. Pace includes stops.</Text>
    </View>
    <TelemetryChart {...common} title={t('Ride distance')} field="distanceKm" unit={unit} scale={scale}/>
    <TelemetryChart {...common} title={t('Overall pace')} field="speedKmh" unit={unit==='mi'?'mph':'km/h'} scale={scale}/>
    <TelemetryChart {...common} title={t('Ride duration')} field="durationMinutes" unit={t('min')}/>
    <TelemetryChart {...common} title={t('Battery usage')} field="battery" unit="%"/>
  </>;
}

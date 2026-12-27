// SPDX-License-Identifier: AGPL-3.0-only
import React,{useMemo,useState} from 'react';
import {ActivityIndicator,ScrollView,StyleSheet,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {rideStatistics,type StatsPeriod} from '../core/rideStatistics';
import {distanceLeft,displaySpeed} from '../core/rideView';
import {countText,t} from '../i18n/core';
import {goBack} from '../services/navigation';
import {useScratchIndex} from '../services/scratchMap';
import {useStore} from '../services/store';
import {useRideSummaries} from '../services/useCollection';
import Text from './LocalizedText';
import {elapsedLabel,RideSummary} from './RideSummary';
import SegmentPicker from './SegmentPicker';
import {IconButton,styles,usePalette} from './ui';

const periods=[{key:'all',title:'All time'},{key:'month',title:'This month'},{key:'year',title:'This year'}] as const;

export default function RideStatistics(){
  const p=usePalette(),{navigationOptions:{unit}}=useStore(),scratch=useScratchIndex();
  const [period,setPeriod]=useState<StatsPeriod>('all');
  const {items,loaded,failed}=useRideSummaries();
  const stats=useMemo(()=>rideStatistics(items,period),[items,period]);
  const tiles=useMemo(()=>Object.keys(scratch.index.tiles).length,[scratch.index.tiles]);
  const duration=elapsedLabel(stats.seconds);
  const average=stats.averageKmh===null?'—':displaySpeed(stats.averageKmh,unit).toFixed(1)+' '+(unit==='mi'?'mph':'km/h');
  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:p.bg}}>
    <ScrollView contentContainerStyle={s.page}>
      <View style={s.title}>
        <IconButton label={t('Back')} icon="chevron-back" onPress={()=>goBack('/settings/group-riding')}/>
        <Text style={[styles.title,{color:p.text,flex:1}]} accessibilityRole="header">Ride statistics</Text>
      </View>
      <SegmentPicker<StatsPeriod> label="Ride statistics" items={periods} value={period} onSelect={setPeriod}/>
      {failed && <Text accessibilityRole="alert" style={{color:p.text}}>Could not read ride analytics.</Text>}
      {!loaded && !failed && <ActivityIndicator color={p.accent}/>}
      {loaded && <>
        <RideSummary count={stats.count} meters={stats.meters} unit={unit} metrics={[
          {label:'Trip time',value:duration,icon:'time-outline'},
          {label:'Average speed',value:average,icon:'speedometer-outline'},
          {label:'Longest ride',value:distanceLeft(stats.longest,unit),icon:'flag-outline'},
          {label:'Explored tiles · all time',value:String(tiles),icon:'layers-outline'},
        ]}/>
        <Text style={{marginHorizontal:6,color:p.muted,lineHeight:19,fontSize:13}}>
          {stats.count?'Statistics use saved rides. Average speed includes stops and may include GPS estimates.':'No saved rides in this period.'}
        </Text>
        {stats.vehicles.length>0&&<View style={{gap:10}}>
          <Text style={[s.heading,{color:p.text}]} accessibilityRole="header">Distance by vehicle</Text>
          <View style={[s.vehicles,{backgroundColor:p.card}]}>
            {stats.vehicles.map(v=><View key={v.id} style={{gap:8}}>
              <View style={s.labels}>
                <Text translate={false} style={[s.name,{color:p.text}]}>{v.name}</Text>
                <Text translate={false} style={{color:p.muted,fontSize:14}}>
                  {v.rides===1?t('1 ride'):countText('{count} rides',v.rides)} · {distanceLeft(v.meters,unit)}
                </Text>
              </View>
              <View style={[s.bar,{backgroundColor:p.line}]}>
                <View style={[s.bar,{backgroundColor:p.accent,width:stats.meters?`${100*v.meters/stats.meters}%`:'0%'}]}/>
              </View>
            </View>)}
          </View>
        </View>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  page:{padding:18,gap:16,paddingBottom:110,maxWidth:720,width:'100%',alignSelf:'center'},
  title:{flexDirection:'row',gap:12,alignItems:'center'},
  heading:{fontSize:19,letterSpacing:-.3,fontWeight:'700',marginStart:5},
  vehicles:{padding:18,borderRadius:20,gap:20},
  labels:{flexDirection:'row',alignItems:'baseline',flexWrap:'wrap',gap:5,justifyContent:'space-between'},
  name:{fontWeight:'600',fontSize:16,flexShrink:1},
  bar:{height:6,borderRadius:4,overflow:'hidden'},
});

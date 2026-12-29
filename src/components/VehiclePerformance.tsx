// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useEffect,useState} from 'react';
import {ActivityIndicator,View,ScrollView} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useBluetoothPreferences} from '../bluetooth/react';
import {metricVisible} from '../bluetooth/preferences';
import {eligiblePerformanceRides,performanceWindows,performanceSeries,type PerformancePoint} from '../core/vehiclePerformance';
import {displaySpeed} from '../core/rideView';
import {languageTag,t,countText} from '../i18n/core';
import {goBack} from '../services/navigation';
import {presentationRides,rideSamples} from '../services/rideHistory';
import {useStore} from '../services/store';
import HistoricalTelemetry from './HistoricalTelemetry';
import InfoButton from './InfoButton';
import Text from './LocalizedText';
import ProgressTrack from './ProgressTrack';
import {Button,IconButton,styles,usePalette} from './ui';

function Comparison({title,points,kind}:{title:string;points:PerformancePoint[];kind:'battery'|'hill'}){
  const p=usePalette(),{navigationOptions:n}=useStore(),{preferences}=useBluetoothPreferences();
  const max=points.reduce((v,point)=>Math.max(v,point.speedKmh),0);
  const number=new Intl.NumberFormat(languageTag(),{minimumFractionDigits:1,maximumFractionDigits:1});
  return <View style={[styles.card,{backgroundColor:p.card,gap:16}]}>
    <View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
      <Ionicons aria-hidden name={kind==='battery'?'battery-half-outline':'trending-up-outline'} size={22} color={p.accent}/>
      <Text accessibilityRole="header" style={{fontWeight:'700',color:p.text,fontSize:17,flex:1}}>{title}</Text>
    </View>
    {points.length<2?<Text style={{color:p.muted}}>Not enough comparable samples yet. Reliable altitude, riding mode and electrical readings are needed.</Text>:
      points.map(({bucket,speedKmh,voltage,current,power,rides})=>{
        const label=kind==='battery'?bucket+'–'+(bucket+20)+'%':bucket===0?'0 ± 1%':
          bucket>0?Math.max(1,bucket-3)+'–'+bucket+'%':bucket+'–'+Math.min(-1,bucket+3)+'%';
        const details=[
          countText('{count} rides',rides),
          metricVisible(preferences,'voltage')&&number.format(voltage)+' V',
          current!==undefined&&metricVisible(preferences,'current')&&number.format(current)+' A',
          power!==undefined&&metricVisible(preferences,'power')&&Math.round(power)+' W',
        ].filter(Boolean).join(' · ');
        return <View key={bucket} style={{gap:6}}>
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,justifyContent:'space-between'}}>
            <Text translate={false} style={{color:p.text,fontWeight:'600'}}>{label}</Text>
            <Text translate={false} style={{color:p.accent,fontWeight:'700',fontVariant:['tabular-nums']}}>
              {number.format(displaySpeed(speedKmh,n.unit))} {n.unit==='mi'?'mph':'km/h'}
            </Text>
          </View>
          <View aria-hidden style={{height:8,borderRadius:6,backgroundColor:p.line,overflow:'hidden'}}>
            <View style={{height:8,borderRadius:6,backgroundColor:p.accent,width:max?100*speedKmh/max+'%' as `${number}%`:'0%'}}/>
          </View>
          <Text translate={false} style={{color:p.muted,fontSize:13}}>{details}</Text>
        </View>;
      })}
  </View>;
}

function SpeedComparisons({id,onReady}:{id:string;onReady:()=>void}){
  const p=usePalette(),{preferences}=useBluetoothPreferences();
  const active=metricVisible(preferences,'speed');
  const [count,setCount]=useState<number>();
  const [result,setResult]=useState<{battery:PerformancePoint[];hills:PerformancePoint[]}>();
  const [error,setError]=useState(false);
  useEffect(()=>{
    let live=true;
    async function run(){
      if(!active)return;
      const rides=eligiblePerformanceRides(await presentationRides(),id);
      if(!live)return;
      setCount(rides.length);
      if(rides.length<10)return;
      const windows=[];
      for(const ride of rides.slice(0,100)){
        if(!live)return;
        const samples=await rideSamples(ride);
        if(!live)return;
        for(const row of performanceWindows(ride,samples))windows.push(row);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(live)setResult({battery:performanceSeries(windows,'battery'),hills:performanceSeries(windows,'hill')});
    }
    void run().catch(()=>{if(live)setError(true);}).finally(()=>{if(live)onReady();});
    return()=>{live=false;};
  },[active,id,onReady]);
  if(!active)return null;
  if(error)return <Text accessibilityRole="alert" style={{color:p.text}}>Could not read ride samples.</Text>;
  if(count!==undefined&&count<10)return <View style={[styles.card,{backgroundColor:p.card}]}>
    <View style={{flexDirection:'row',gap:8,alignItems:'center'}}>
      <Ionicons aria-hidden name="bluetooth-outline" size={20} color={p.accent}/>
      <Text style={{color:p.text,fontWeight:'600',flex:1}}>Speed comparisons</Text>
      <Text translate={false} style={{color:p.muted}}>{count} / 10</Text>
    </View>
    <ProgressTrack label={t('Speed comparisons')} ratio={count/10}/>
    <Text style={{color:p.muted,fontSize:14,lineHeight:20}}>Available after ten qualifying Bluetooth rides on this vehicle.</Text>
  </View>;
  if(!result)return <ActivityIndicator accessibilityLabel={t('Analyzing rides')} color={p.accent}/>;
  return <>
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <Text style={{color:p.text,fontSize:20,fontWeight:'700',flex:1}}>Speed comparisons</Text>
      <InfoButton title={t('Vehicle performance')}>Observational comparisons, not proof of cause. Battery comparisons use sustained flat riding in similar mode, speed cap, temperature and current bands. Hill comparisons use similar charge, mode and temperature. Stops, stale readings, charging and unreliable altitude are excluded.</InfoButton>
    </View>
    {metricVisible(preferences,'batteryPercent')&&<Comparison title={t('Speed & battery charge')} points={result.battery} kind="battery"/>}
    <Comparison title={t('Speed & road gradient')} points={result.hills} kind="hill"/>
    <Text style={{color:p.muted,fontSize:13}}>Comparisons, not proof of cause.</Text>
  </>;
}

export default function VehiclePerformance({id}:{id:string}){
  const p=usePalette(),{vehicles}=useStore();
  const [revision,setRevision]=useState(0),[busy,setBusy]=useState(true);
  const onReady=React.useCallback(()=>setBusy(false),[]);
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
    <ScrollView contentContainerStyle={{padding:18,paddingBottom:110,gap:16,maxWidth:700,width:'100%',alignSelf:'center'}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
        <IconButton label={t('Back')} icon="chevron-back" onPress={()=>goBack(`/scooter/${id}`)}/>
        <View style={{flex:1,gap:4}}>
          <Text accessibilityRole="header" style={[styles.title,{color:p.text}]}>Vehicle performance</Text>
          <Text translate={false} style={{color:p.muted}}>{vehicles.find(v=>v.id===id)?.name}</Text>
        </View>
      </View>
      <SpeedComparisons key={id+':'+revision} id={id} onReady={onReady}/>
      <HistoricalTelemetry vehicleId={id} revision={revision}/>
      <Button title={t('Refresh analytics')} icon="refresh-outline" secondary loading={busy} disabled={busy}
        onPress={()=>{setBusy(true);setRevision(v=>v+1);}}/>
    </ScrollView>
  </SafeAreaView>;
}

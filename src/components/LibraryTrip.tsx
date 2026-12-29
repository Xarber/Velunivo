// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import {router} from 'expo-router';
import React,{memo,useMemo,useState} from 'react';
import {StyleSheet,View} from 'react-native';
import {estimate,minutes} from '../core/eta';
import {recordedTime} from '../core/playback';
import {libraryBattery} from '../core/libraryPreview';
import {journeyTitle} from '../core/places';
import type {RecordedRide} from '../core/recordings';
import {distanceLeft} from '../core/rideView';
import type {Coord,Route,Vehicle} from '../core/types';
import {batteryLabel} from '../core/vehicles';
import {countText,languageTag,t} from '../i18n/core';
import Text from './LocalizedText';
import MotionView from './MotionView';
import PressMotion from './PressMotion';
import RoutePreview from './RoutePreview';
import {Button,IconButton,usePalette} from './ui';

type TripProps={
  trip:Route|RecordedRide; unit:'km'|'mi'; locked:boolean;
  vehicle:Vehicle; showBattery:boolean; onOpen():void;
  onShare?():void; onDelete():void;
};

function position(point?:Coord){
  return point ? point[1].toFixed(5)+', '+point[0].toFixed(5):'';
}

function Fact({icon,label,value}:{icon:keyof typeof Ionicons.glyphMap;label:string;value:string}){
  const p=usePalette();
  return <View style={s.fact} accessible accessibilityLabel={t(label)+' · '+value}>
    <Ionicons aria-hidden name={icon} size={17} color={p.accent}/>
    <Text translate={false} style={[s.value,{color:p.text}]}>{value}</Text>
  </View>;
}

function Stop({label,name,point}:{label:string;name?:string;point?:Coord}){
  const p=usePalette();
  const address=position(point);
  return <View style={{gap:2}}>
    <Text style={{color:p.muted,fontSize:13}}>{label}</Text>
    <Text translate={false} selectable style={{color:p.text,fontSize:15}}>{name||address}</Text>
    {!!name && !!address && name!==address &&
      <Text translate={false} selectable style={{color:p.muted,fontSize:13}}>{address}</Text>}
  </View>;
}

export default memo(function LibraryTrip({trip,vehicle,unit,showBattery,locked,onOpen,onDelete,onShare}:TripProps){
  const p=usePalette();
  const [more,setMore]=useState(false);
  const ride='samples' in trip?trip:undefined;
  const route='coordinates' in trip?trip:undefined;
  const live=ride?.status==='recording';
  const date=ride?.startedAt??route?.savedAt;
  const title=journeyTitle(trip.startLabel,trip.endLabel,trip.name,date);
  const planned=useMemo(()=>route?estimate(route,vehicle):null,[route,vehicle]);
  // Keep the map instance and route stable while editing or expanding a row.
  const path=useMemo<Route|undefined>(()=>route??(ride && ride.preview.length>1 ? {
    id:'preview-'+ride.id,name:ride.name,kind:'track',coordinates:ride.preview,
    steps:[],details:{},source:'gpx',warnings:[],
  }:undefined),[ride,route]);
  const duration=ride?recordedTime(ride):planned&&planned.seconds>=0?minutes(planned.seconds):undefined;
  const battery=ride?libraryBattery(ride,showBattery):undefined;
  const distance=ride?.meters??planned?.meters;
  return <View style={[s.card,{backgroundColor:p.card}]}>
    <View style={s.row}>
      <View style={{flex:1,minWidth:0,gap:4}}>
        <Text accessibilityRole="header" translate={false} numberOfLines={2} style={[s.name,{color:p.text}]}>{title}</Text>
        {!!date && <Text translate={false} style={{color:p.muted,fontSize:13}}>
          {new Date(date).toLocaleString(languageTag(),{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
          {ride?' · '+ride.vehicle.name:''}
        </Text>}
      </View>
      <PressMotion accessibilityRole="button" accessibilityState={{expanded:more}} aria-expanded={more}
        accessibilityLabel={t('Details')+' · '+title} onPress={()=>setMore(v=>!v)}
        style={[s.more,{backgroundColor:more?p.line:'transparent'}]}>
        <Ionicons aria-hidden name={more?'chevron-up':'ellipsis-horizontal'} size={23} color={p.accent}/>
      </PressMotion>
    </View>
    {more && <MotionView style={[s.details,{borderColor:p.line}]}>
      <Stop label="Start" name={trip.startLabel} point={ride?.start??route?.coordinates[0]}/>
      {route?.waypoints?.map((stop,i)=><Stop key={i} label={t('Stop')+' '+(i+1)} name={stop.label}/>)}
      <Stop label="Arrival" name={trip.endLabel} point={ride?.end??route?.coordinates.at(-1)}/>
      {ride && <Text style={{color:p.muted}}>{ride.samples} timestamped fixes · {ride.status}</Text>}
      {battery!==undefined && <Text style={{color:p.muted}}>Battery used · {battery}%{ride?.batteryUsageSource==='bluetooth'?' · vehicle telemetry':''}</Text>}
      {route && <Text style={{color:p.muted}}>{route.steps.length===1?t('1 instruction'):route.steps.length?countText('{count} instructions',route.steps.length):t('Track only')}</Text>}
      <View style={s.actions}>
        {!!onShare && <View style={s.primary}>
          <Button title={t(ride?'Share recorded ride':'Export route as GPX')} icon="share-outline" secondary
            disabled={!!ride&&(!ride.samples||live)} onPress={onShare}/>
        </View>}
        <IconButton label={t(ride?'Delete recorded ride':'Delete saved route')} icon="trash-outline" disabled={live} onPress={onDelete}/>
      </View>
    </MotionView>}
    {path && path.coordinates.length>1 && <RoutePreview route={path} height={148}/>}
    <View style={s.facts}>
      {distance!==undefined && <Fact icon="navigate-outline" label="Distance" value={distanceLeft(distance,unit)}/>}
      {duration!==undefined && <Fact icon="time-outline" label="Duration" value={duration}/>}
      {battery!==undefined && <Fact icon="battery-half-outline" label="Battery used" value={battery+'%'}/>}
      {!!ride?.groupRiders?.length && <Fact icon="people-outline" label="Group riders" value={String(ride.groupRiders.length)}/>}
    </View>
    {planned && <Text style={{color:p.muted,fontSize:14}}>{batteryLabel(planned.meters,vehicle)}</Text>}
    {ride && (live||ride.status==='interrupted') && <Text style={{color:p.text,fontWeight:'600'}}>{live?'Recording':'Interrupted'}</Text>}
    {ride?.estimatedSpeed && <Text style={{color:p.dark?'#FFD681':'#855200'}}>GPS speed estimates may be inaccurate.</Text>}
    {ride?.bluetooth?.simulated && <Text style={{color:p.dark?'#FFD681':'#855200'}}>Contains SIMULATED vehicle telemetry · GPS track is recorded normally</Text>}
    <View style={s.actions}>
      <View style={s.primary}>
        <Button title={t(ride?'Start again':'Open')} icon="navigate-outline"
          disabled={locked||!!ride&&(!ride.start||!ride.end||live)} onPress={onOpen}/>
      </View>
      {ride && <>
        <IconButton label={t('Replay recorded ride')} icon="play-outline" disabled={locked||!ride.samples||live}
          onPress={()=>router.push({pathname:'/offline/replay',params:{id:ride.id}})}/>
        <IconButton label={t('Ride analytics')} icon="stats-chart-outline" disabled={live}
          onPress={()=>router.push({pathname:'/offline/analytics',params:{id:ride.id}})}/>
      </>}
    </View>
  </View>;
});

const s=StyleSheet.create({
  card:{padding:14,borderRadius:22,gap:14,marginBottom:14},
  row:{flexDirection:'row',alignItems:'center',gap:6},
  name:{fontSize:19,letterSpacing:-.35,fontWeight:'700'},
  more:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center'},
  details:{borderTopWidth:StyleSheet.hairlineWidth,paddingTop:12,gap:12},
  facts:{flexDirection:'row',flexWrap:'wrap',columnGap:18,rowGap:8},
  fact:{flexDirection:'row',alignItems:'center',gap:5,flexShrink:1},
  value:{fontWeight:'600',fontSize:15,flexShrink:1,fontVariant:['tabular-nums']},
  actions:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},
  primary:{flexGrow:1,flexBasis:142,minWidth:0,maxWidth:'100%'},
});

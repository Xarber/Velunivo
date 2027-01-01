// SPDX-License-Identifier: AGPL-3.0-only
import React,{memo,useRef,useState} from 'react';
import {Image,Platform,Pressable,StyleSheet,View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import RideSymbol from './RideSymbol';
import {displaySpeed} from '../core/rideView';
import type {Vehicle} from '../core/types';
import {t} from '../i18n/core';
import {useStore} from '../services/store';
import {photoUri} from '../services/vehiclePhotos';
import {usePalette} from './ui';
import Text from './LocalizedText';
import VehicleBatterySummary from './VehicleBatterySummary';
import {choiceInput} from './choiceInput';
import {motionProps} from './WebMotion';
import MotionView from './MotionView';

// Web computes the rest of each label from the rendered name, speed limits
// and battery status. This keeps it accurate as fresh readings come in.
export function VehicleActionName({action}:{action:string}) {
  if(Platform.OS!=='web')return null;
  return <span style={{position:'absolute',height:1,width:1,overflow:'hidden',clipPath:'inset(50%)'}}>{action} </span>;
}

export function VehicleSymbol({kind,size=32}:{kind:Vehicle['kind'];size?:number}){
  const p=usePalette();
  return <RideSymbol name={kind==='ebike'?'bicycle-electric':'scooter-electric'} size={size} color={p.accent}/>;
}

export const VehicleIcon=memo(function VehicleIcon({vehicle,size=38}:{vehicle:Vehicle;size?:number}) {
  const p=usePalette();
  const [failed,setFailed]=useState<string|null>(null);
  const frame={width:size,height:size,borderRadius:Math.min(18,size*.28)};
  if(vehicle.photo && failed!==vehicle.photo){
    return <Image aria-hidden={Platform.OS==='web'} accessibilityLabel={t(`${vehicle.name} photo`)} source={{uri:photoUri(vehicle.photo)}}
      onError={()=>setFailed(vehicle.photo)} style={frame} resizeMode="cover"/>;
  }
  const fallback=!vehicle.icon || vehicle.icon==='sharing-scooter'
    || vehicle.icon===(vehicle.kind==='ebike'?'🚲':'🛴');
  return <View aria-hidden={Platform.OS==='web'} style={[frame,s.center,{backgroundColor:p.accent+(p.dark?'1A':'12')}]}
    accessibilityLabel={t(vehicle.kind==='ebike'?'E-bike icon':'E-scooter icon')}>
    {fallback?<VehicleSymbol kind={vehicle.kind} size={size*.71}/>:
      <Text translate={false} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}
        style={{fontSize:size*.65}}>{vehicle.icon}</Text>}
  </View>;
});

function VehicleLimit({label,speed,unit}:{label:'Top speed'|'Ride limit';speed:number;unit:'km'|'mi'}){
  const p=usePalette();
  const value=`${displaySpeed(speed,unit).toFixed(0)}\u00a0${unit==='mi'?'mph':'km/h'}`;
  const style=[s.limit,{color:p.muted}];
  // Android permits a line break after the slash in km/h even with a
  // nonbreaking space before the unit. Wrap the entire reading instead.
  if(Platform.OS==='android')return <View style={s.limitPair}>
    <Text translate={false} style={style}>{t(label)}</Text>
    <Text translate={false} style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.85}>{value}</Text>
  </View>;
  return <Text translate={false} style={style}>{t(label)} {value}</Text>;
}

export const VehicleSummary=memo(function VehicleSummary({vehicle,unit,garage=false,selected=false}:{
  vehicle:Vehicle;unit:'km'|'mi';garage?:boolean;selected?:boolean;
}){
  const p=usePalette();
  const type=vehicle.kind==='ebike'?'E-bike':'E-scooter';
  const name=vehicle.name||'Unnamed vehicle';
  return <>
    <VehicleIcon vehicle={vehicle} size={garage?54:42}/>
    <View style={s.details}>
      <View style={s.name}>
        <Text numberOfLines={2} style={{flexShrink:1,color:p.text,fontSize:garage?17:16,fontWeight:'700'}}>{name}</Text>
        {garage&&selected&&<Ionicons name="checkmark-circle" size={18} color={p.accent} accessibilityLabel={t('Current vehicle')}/>}
      </View>
      {garage && name!==type && vehicle.id!=='sharing-scooter' && <Text style={{color:p.muted,fontSize:13}}>{type}</Text>}
      <View style={s.limits}>
        <VehicleLimit label="Top speed" speed={vehicle.maxSpeed} unit={unit}/>
        <VehicleLimit label="Ride limit" speed={vehicle.ridingLimit} unit={unit}/>
      </View>
      <VehicleBatterySummary vehicleId={vehicle.id}/>
    </View>
  </>;
});

export default function VehicleSelector({disabled=false,outlined=false}:{disabled?:boolean;outlined?:boolean}) {
  const [open,setExpanded]=useState(false);
  const trigger=useRef<View>(null);
  const {profile,vehicles,chooseVehicle,vehicleLocked,navigationOptions}=useStore();
  const p=usePalette();
  const alternatives=vehicles.filter(vehicle=>vehicle.id!==profile.id);
  const locked=disabled || vehicleLocked || !alternatives.length;
  const expanded=open && !locked;
  return <View style={{gap:8}}>
    <Pressable ref={trigger} {...motionProps('row')} accessibilityRole="button" disabled={locked} aria-expanded={expanded}
      accessibilityLabel={Platform.OS==='web'?undefined:t('Choose ride vehicle')} accessibilityValue={{text:t(profile.name)}}
      accessibilityState={{expanded,disabled:locked}} onPress={()=>setExpanded(v=>!v)}
      style={({pressed})=>[s.row,outlined&&{padding:12,borderColor:p.line,borderWidth:1},pressed&&{backgroundColor:p.line}]}>
      {Platform.OS==='web'&&<VehicleActionName action={t('Choose ride vehicle')}/>}
      <VehicleSummary vehicle={profile} unit={navigationOptions.unit}/>
      {!locked&&<Ionicons aria-hidden name={expanded?'chevron-up':'chevron-down'} size={19} color={p.accent}/>}
    </Pressable>
    {expanded && <MotionView style={[s.options,{backgroundColor:p.card}]} accessibilityRole="radiogroup"
        accessibilityLabel={t('Choose ride vehicle')}>
      {alternatives.map((v,index)=>(
        <Pressable {...motionProps('row')} key={v.id} accessibilityRole="radio" {...choiceInput(false,locked,index===0)}
          accessibilityLabel={Platform.OS==='web'?undefined:t(`Use ${v.name}`)} accessibilityState={{checked:false,disabled:locked}}
          disabled={locked} onPress={()=>{chooseVehicle(v.id);setExpanded(false);if(Platform.OS==='web')trigger.current?.focus();}}
          style={({pressed})=>[s.row,s.option,pressed&&{backgroundColor:p.line}]}>
          {index>0&&<View style={[s.rule,{backgroundColor:p.line}]}/>}
          <VehicleSummary vehicle={v} unit={navigationOptions.unit}/>
        </Pressable>
      ))}
    </MotionView>}
  </View>;
}
const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:11,minHeight:48,borderRadius:16},
  center:{alignItems:'center',justifyContent:'center',overflow:'hidden'},
  details:{flex:1,minWidth:0,gap:4},
  name:{flexDirection:'row',gap:6,alignItems:'center'},
  limits:{flexDirection:'row',flexWrap:'wrap',columnGap:12,rowGap:1},
  limitPair:{flexDirection:'row',flexWrap:'wrap',columnGap:4,maxWidth:'100%'},
  limit:{fontSize:13,lineHeight:18,fontVariant:['tabular-nums']},
  options:{borderRadius:18,overflow:'hidden'},
  rule:{position:'absolute',top:0,start:65,end:0,height:StyleSheet.hairlineWidth},
  option:{padding:12,borderRadius:0},
});

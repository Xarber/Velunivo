// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {StyleSheet, View} from 'react-native';
import type {NavigationOptions, Vehicle} from '../core/types';
import {displaySpeed} from '../core/rideView';
import Text from './LocalizedText';
import SegmentPicker from './SegmentPicker';
import {usePalette} from './ui';

type SummaryProps = {
  profile: Vehicle;
  unit: NavigationOptions['unit'];
  energy: string | null;
  heading: string;
  compassStatus?: string;
  precise: boolean;
};

export function RideVehicleSummary({profile,unit}:Pick<SummaryProps,'profile'|'unit'>) {
  const p = usePalette();
  const limit = displaySpeed(Math.min(profile.maxSpeed, profile.ridingLimit), unit).toFixed(0);
  return <View style={[s.row,{flexWrap:'wrap'}]}>
      <View style={[s.row,{flexGrow:1,flexBasis:142}]}>
        <Ionicons aria-hidden name={profile.kind === 'ebike' ? 'bicycle' : 'flash-outline'} size={19} color={p.accent}/>
        <Text translate={false} style={[s.value,{fontWeight:'700',fontSize:16,color:p.text}]}>{profile.name}</Text>
      </View>
      <View style={[s.row,{maxWidth:'100%'}]}>
        <Ionicons aria-hidden name="speedometer-outline" size={17} color={p.muted}/>
        <Text style={{fontWeight:'600',color:p.text,flexShrink:1}}>Cap {limit} {unit === 'mi' ? 'mph' : 'km/h'}</Text>
      </View>
  </View>;
}

export function RideControlSummary({profile, unit, energy, heading, compassStatus, precise}: SummaryProps) {
  const p = usePalette();
  return <View style={[s.summary,{backgroundColor:p.card}]}>
    <RideVehicleSummary profile={profile} unit={unit}/>
    <View style={s.row}>
      <Ionicons aria-hidden name="battery-half-outline" size={19} color={p.muted}/>
      <Text style={[s.value,{color:p.muted}]}>{energy ?? 'Range unknown'}</Text>
    </View>
    <View style={s.row}>
      <Ionicons aria-hidden name="compass-outline" size={19} color={p.muted}/>
      <Text style={[s.value,{color:p.muted}]}>
        <Text>{heading}</Text>{!!compassStatus && compassStatus !== heading && <> · <Text>{compassStatus}</Text></>}
        {!precise && <> · <Text>Waiting for a precise GPS fix</Text></>}
      </Text>
    </View>
  </View>;
}

const volumes = [
  {key:'loud',title:'Loud'},
  {key:'quiet',title:'Quiet'},
  {key:'off',title:'Off'},
] as const;

export function DirectionVolume({value, onChange}: {
  value: NavigationOptions['volume'];
  onChange(volume: NavigationOptions['volume']): void;
}) {
  const p = usePalette();
  return <View style={{gap:8}}>
    <View style={s.row}>
      <Ionicons name={value === 'off' ? 'volume-mute-outline' : value === 'quiet' ? 'volume-low-outline' : 'volume-high-outline'}
        color={p.muted} size={18} aria-hidden/>
      <Text style={{fontSize:12,fontWeight:'600',color:p.muted}}>DIRECTION VOLUME</Text>
    </View>
    <SegmentPicker label="DIRECTION VOLUME" items={volumes} value={value} onSelect={onChange}/>
  </View>;
}

const s = StyleSheet.create({
  summary: {borderRadius:18, padding:14, gap:10},
  row: {flexDirection:'row',alignItems:'center',gap:8},
  value: {flex:1,minWidth:0,fontSize:14,lineHeight:20},
});

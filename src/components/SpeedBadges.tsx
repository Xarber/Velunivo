import {t} from '../i18n/core';
import Text from './LocalizedText';
import {BridgeSnapshot} from '../bluetooth/types';
import React from 'react';
import VehicleBatteryBadge from './VehicleBatteryBadge';
import {useBluetoothDisplay,useBluetoothPreferences} from '../bluetooth/react';
import {rideSpeeds} from '../core/rideSpeed';
import {useStore} from '../services/store';
import SpeedReadout from './SpeedReadout';
import {View} from 'react-native';
import { Route, Fix, Vehicle } from '../core/types';
import { displaySpeed, freshFix, roadSpeedLimit } from '../core/rideView';
import { usePalette } from './ui';
export default function SpeedBadges({ route, fix, index, offRoute, now, unit, profile, simulation, recorded,meters }: { route: Route | null; fix: Fix | null; index?: number; offRoute?: boolean; now: number; unit: 'km' | 'mi'; profile: Vehicle; simulation: boolean; meters?:number;recorded?:BridgeSnapshot }) {
  const live=useBluetoothDisplay(profile.id,!recorded&&'speed'),snapshot=recorded || live,{preferences}=useBluetoothPreferences();
  const {navigationOptions:options}=useStore();
  const speeds=rideSpeeds(options,preferences,profile.id,fix,snapshot,now,simulation&&!recorded);
  const p=usePalette(),limit=freshFix(fix,now)&&!offRoute?roadSpeedLimit(route,index):null;
  const number = (v: number | null) => v === null ? '—' : displaySpeed(v, unit).toFixed(0), u = unit === 'mi' ? 'mph' : 'km/h';
  return <View pointerEvents="none" style={{gap:10,alignItems:'center',maxWidth:speeds.secondarySource?145:90}}>
    <SpeedReadout speeds={speeds} unit={unit} limit={Math.min(profile.maxSpeed,profile.ridingLimit,limit??Infinity)} replay={!!recorded} simulation={simulation}/>
    {(!recorded||route)&&<><View accessibilityLabel={t(`Mapped road speed limit ${limit === null ? 'unknown' : number(limit) + ' ' + u}`)} style={{ width: 58, height: 58, borderRadius: 30, borderWidth: 5, borderColor: '#D85847', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', boxShadow: '0 3px 10px #00000025' }}><Text style={{ fontSize: 24, fontWeight: '800', color: '#162C35' }}>{number(limit)}</Text></View><Text style={{ backgroundColor: p.card, color: p.muted, padding: 5, borderRadius: 8, fontSize: 10 }}>{limit === null ? 'Limit unknown' : `Road · ${u}`}</Text></>}{(!!recorded || !simulation || snapshot.simulated) && <VehicleBatteryBadge vehicleId={profile.id} now={now} snapshot={recorded} meters={meters}/>}</View>;
}

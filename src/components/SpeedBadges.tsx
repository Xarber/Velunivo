import {t} from '../i18n/core';
import Text from './LocalizedText';
import {BridgeSnapshot} from '../bluetooth/types';
import React from 'react';
import VehicleBatteryBadge from './VehicleBatteryBadge';
import {useBluetoothDisplay,useBluetoothPreferences} from '../bluetooth/react';
import {rideSpeeds,type SpeedDisplay} from '../core/rideSpeed';
import {useStore} from '../services/store';
import SpeedReadout from './SpeedReadout';
import {View} from 'react-native';
import { Route, Fix, Vehicle } from '../core/types';
import { displaySpeed, freshFix, roadSpeedLimit } from '../core/rideView';
import { usePalette } from './ui';
export default function SpeedBadges({ route, fix, index, offRoute, now, unit, profile, simulation, recorded,meters,short }: { route: Route | null; fix: Fix | null; index?: number; offRoute?: boolean; now: number; unit: 'km' | 'mi'; profile: Vehicle; simulation: boolean; short?:boolean; meters?:number;recorded?:BridgeSnapshot }) {
  const live=useBluetoothDisplay(profile.id,!recorded&&'speed'),snapshot=recorded || live,{preferences}=useBluetoothPreferences();
  const {navigationOptions:options}=useStore();
  const speeds=rideSpeeds(options,preferences,profile.id,fix,snapshot,now,simulation&&!recorded);
  const limit=freshFix(fix,now)&&!offRoute?roadSpeedLimit(route,index):null;
  return <RideSpeedDisplay speeds={speeds} unit={unit} cap={Math.min(profile.maxSpeed,profile.ridingLimit)}
    limit={limit} short={short} showSign={!recorded||!!route} replay={!!recorded} simulation={simulation}>
    {(!!recorded||!simulation||snapshot.simulated)&&<VehicleBatteryBadge vehicleId={profile.id} now={now} snapshot={recorded} meters={meters}/>}
  </RideSpeedDisplay>;
}

// A short viewport has room across the map, but the sign and battery
// cannot stack below both speeds without touching the map toolbar.
export function RideSpeedDisplay({speeds,unit,cap,limit,short,showSign=true,replay,simulation,children}:{
  speeds:SpeedDisplay;unit:'km'|'mi';cap:number;limit:number|null;short?:boolean;
  showSign?:boolean;replay?:boolean;simulation?:boolean;children?:React.ReactNode;
}){
  const p=usePalette();
  const number=limit===null?'—':displaySpeed(limit,unit).toFixed(0);
  const label=limit===null?'Limit unknown':`Road · ${unit==='mi'?'mph':'km/h'}`;
  const size=short?52:58;
  return <View testID="ride-speeds" pointerEvents="none"
    style={{gap:8,alignItems:short?'flex-end':'center',maxWidth:short?undefined:speeds.secondarySource?145:90}}>
    <View style={{flexDirection:short?'row':'column',gap:short?7:10,alignItems:'center'}}>
      <SpeedReadout speeds={speeds} unit={unit} limit={Math.min(cap,limit??Infinity)} replay={replay} simulation={simulation}/>
      {showSign&&<View style={{alignItems:'center',gap:short?4:10,maxWidth:short?89:undefined}}>
        <View accessibilityLabel={t(`Mapped road speed limit ${limit===null?'unknown':number}`)}
          style={{width:size,height:size,borderRadius:size/2,borderWidth:5,borderColor:'#D85847',
            backgroundColor:'#fff',alignItems:'center',justifyContent:'center',boxShadow:'0 3px 10px #00000025'}}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:short?22:24,fontWeight:'800',color:'#162C35'}}>{number}</Text>
        </View>
        <Text style={{backgroundColor:p.card,color:p.muted,padding:5,borderRadius:8,fontSize:10,textAlign:'center'}}>{label}</Text>
      </View>}
    </View>
    {children}
  </View>;
}

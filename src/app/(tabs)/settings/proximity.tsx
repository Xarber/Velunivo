// SPDX-License-Identifier: AGPL-3.0-only
import {router,useLocalSearchParams} from 'expo-router';
import React,{useState,useSyncExternalStore} from 'react';
import {Platform,ScrollView,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {bluetoothBridge} from '../../../bluetooth/service';
import {ActionRow,RowGroup} from '../../../components/InsetRows';
import Text from '../../../components/LocalizedText';
import ProximitySettings from '../../../components/ProximitySettings';
import {IconButton,styles,usePalette} from '../../../components/ui';
import {proximityAvailability,proximityChoices} from '../../../core/proximityDirectory';
import {t} from '../../../i18n/core';
import {goBack} from '../../../services/navigation';
import {useStore} from '../../../services/store';

// Only mount a settings store after the user has left search and selected
// a supported vehicle. A route parameter never selects a pairing or a serial.
export default function ProximityDirectory() {
  const p=usePalette();
  const {setting}=useLocalSearchParams<{setting?:string}>();
  const section=setting==='airlock' && Platform.OS!=='web'?'airlock':'trusted';
  const {vehicles,profile,vehicleLocked}=useStore();
  const [selected,choose]=useState<string>();
  const availability=useSyncExternalStore(bluetoothBridge.subscribe,
    ()=>proximityAvailability(vehicles,id=>bluetoothBridge.association(id),id=>!!bluetoothBridge.verifiedM365(id)),
    ()=>'');
  const {options,active}=proximityChoices(vehicles,availability,selected,profile.id);
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
    <View style={{width:'100%',maxWidth:700,alignSelf:'center',paddingHorizontal:18,
      paddingVertical:12,flexDirection:'row',alignItems:'center',gap:12}}>
      <IconButton label={t('Back')} icon="chevron-back" onPress={()=>goBack('/settings')}/>
      <Text accessibilityRole="header" style={[styles.title,{flex:1,color:p.text}]}>
        {options.length?'Scooter controls':section==='airlock'?'Airlock · Experimental':'Trusted places'}
      </Text>
    </View>
    <ScrollView contentContainerStyle={{width:'100%',maxWidth:700,alignSelf:'center',gap:16,
      paddingHorizontal:18,paddingTop:6,paddingBottom:110}}>
      {!options.length?<RowGroup>
        <ActionRow icon="bluetooth-outline" title="Vehicles"
          subtitle={vehicleLocked?'Finish your current ride before editing vehicles.':'Connect a paired scooter with authenticated Bluetooth to enable proximity controls.'}
          disabled={vehicleLocked} disclosure={!vehicleLocked} onPress={()=>router.push('/scooter')}/>
      </RowGroup>:options.length===1 && active?
        <Text translate={false} style={{color:p.muted,fontWeight:'600',fontSize:16}}>{active.name}</Text>:
        <RowGroup choices label="Vehicles">
          {options.map((vehicle,i)=><ActionRow key={vehicle.id} separated={i>0} icon="bluetooth-outline"
            checked={active?.id===vehicle.id} title={vehicle.name} onPress={()=>choose(vehicle.id)}/>)}
        </RowGroup>}
      {active&&<ProximitySettings key={active.id} id={active.id} section={section}/>}
    </ScrollView>
  </SafeAreaView>;
}

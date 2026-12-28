// SPDX-License-Identifier: AGPL-3.0-only
import React,{useState} from 'react';
import {Platform,ScrollView,StyleSheet,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {router} from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import ActionMenu from '../../../components/ActionMenu';
import Text from '../../../components/LocalizedText';
import PressMotion from '../../../components/PressMotion';
import {VehicleActionName,VehicleSummary,VehicleSymbol} from '../../../components/VehicleSelector';
import {IconButton,styles,usePalette} from '../../../components/ui';
import {t} from '../../../i18n/core';
import {useStore} from '../../../services/store';

export default function Vehicles() {
  const p=usePalette();
  const {vehicles,profile,addVehicle,vehicleLocked,navigationOptions}=useStore();
  const [adding,setAdding]=useState(false);
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
    <ScrollView contentContainerStyle={s.list}>
      <View style={s.heading}>
        <Text accessibilityRole="header" style={[styles.title,{color:p.text,flexShrink:1}]}>Vehicles</Text>
        <IconButton label={t('Add vehicle')} icon="add" disabled={vehicleLocked} onPress={()=>setAdding(true)}/>
      </View>
      {vehicles.map(v=><PressMotion key={v.id} accessibilityRole="button" accessibilityLabel={Platform.OS==='web'?undefined:t(`Edit ${v.name}`)}
        accessibilityState={{selected:v.id===profile.id}} onPress={()=>router.push(`/scooter/${v.id}`)}
        style={({pressed})=>[s.card,{backgroundColor:pressed?p.line:p.card}]}>
        {Platform.OS==='web'&&<VehicleActionName action={t('Edit')}/>}
        <VehicleSummary vehicle={v} unit={navigationOptions.unit} garage selected={v.id===profile.id}/>
        <Ionicons aria-hidden name="chevron-forward" color={p.muted} size={18}/>
      </PressMotion>)}
      <View style={s.footer}>
        <Ionicons name={vehicleLocked?'lock-closed-outline':'checkmark-circle'} color={vehicleLocked?p.muted:p.accent} size={17}/>
        <Text style={{flex:1,color:p.muted,fontSize:13,lineHeight:18}}>
          {vehicleLocked?'Finish your current ride before editing vehicles.':'Change your ride vehicle in Where to.'}
        </Text>
      </View>
    </ScrollView>
    <ActionMenu title={t('Add a vehicle')} onClose={()=>setAdding(false)}
      actions={!adding?null:(['escooter','ebike'] as const).map(kind=>({
        title:kind==='ebike'?'E-bike':'E-scooter',
        leading:<VehicleSymbol kind={kind} size={32}/>,
        disabled:vehicleLocked,
        onPress:()=>{const id=addVehicle(kind);if(id)router.push(`/scooter/${id}`);},
      }))}/>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  list:{padding:20,gap:12,width:'100%',maxWidth:700,alignSelf:'center',paddingBottom:90},
  heading:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:12,marginBottom:6},
  card:{padding:16,borderRadius:21,borderCurve:'continuous',gap:13,flexDirection:'row',alignItems:'center'},
  footer:{flexDirection:'row',gap:6,alignItems:'flex-start',paddingHorizontal:8,paddingTop:3},
});

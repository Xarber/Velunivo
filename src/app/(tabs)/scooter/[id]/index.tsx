// SPDX-License-Identifier: AGPL-3.0-only
import React,{useState,useSyncExternalStore} from 'react';
import {Alert,Platform,ScrollView,StyleSheet,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {router,useLocalSearchParams} from 'expo-router';
import {canPairVehicle} from '../../../../bluetooth/policy';
import {bluetoothBridge} from '../../../../bluetooth/service';
import {ActionRow,RowGroup} from '../../../../components/InsetRows';
import {FormViewport,phoneForm} from '../../../../components/KeyboardPage';
import Text from '../../../../components/LocalizedText';
import SharedVehicleStats from '../../../../components/SharedVehicleStats';
import VehicleCareNotice from '../../../../components/VehicleCareNotice';
import VehicleLockControls from '../../../../components/VehicleLockControls';
import {VehicleSummary} from '../../../../components/VehicleSelector';
import VehicleSignalMeter from '../../../../components/VehicleSignalMeter';
import {IconButton,styles,usePalette} from '../../../../components/ui';
import {t} from '../../../../i18n/core';
import {goBack} from '../../../../services/navigation';
import {useStore} from '../../../../services/store';

function Connection({id}:{id:string}){
  // The settings directory needs pairing state, not the live packet stream.
  const paired=useSyncExternalStore(bluetoothBridge.subscribe,()=>!!bluetoothBridge.association(id),()=>false);
  return <View style={{gap:10}}>
    <RowGroup>
      <ActionRow icon="bluetooth-outline" title={paired?'Bluetooth Connection':'Add Bluetooth Pairing'}
        onPress={()=>router.push(`/scooter/${id}/bluetooth`)}/>
    </RowGroup>
    {paired&&<VehicleSignalMeter id={id}/>}
  </View>;
}

export default function EditVehicle(){
  const {id}=useLocalSearchParams<{id:string}>();
  const p=usePalette();
  const {vehicles,deleteVehicle,vehicleLocked,navigationOptions,profile}=useStore();
  const v=vehicles.find(item=>item.id===id);
  const [error,setError]=useState(''),[deleting,setDeleting]=useState(false);
  const shared=id==='sharing-scooter';
  const canDelete=!shared&&vehicles.some(item=>item.id!==id&&item.id!=='sharing-scooter');
  function remove(){
    if(!canDelete||deleting||vehicleLocked)return;
    const act=()=>{
      setDeleting(true);
      void deleteVehicle(id).then(()=>router.replace('/scooter')).catch(e=>setError(e.message)).finally(()=>setDeleting(false));
    };
    const title=t('Delete vehicle?'),body=t('Saved routes and recorded rides will remain.');
    if(Platform.OS==='web'){
      if(window.confirm(title+' '+body))act();
    }else Alert.alert(title,body,[{text:t('Cancel'),style:'cancel'},{text:t('Delete'),style:'destructive',onPress:act}]);
  }
  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:p.bg}}>
    <FormViewport><ScrollView {...phoneForm} contentContainerStyle={s.page}>
      <View style={s.row}>
        <IconButton label={t('Back to vehicles')} icon="chevron-back" onPress={()=>goBack('/scooter')}/>
        <Text accessibilityRole="header" style={[styles.title,{color:p.text,flex:1}]}>{v?'Vehicle settings':'Vehicle removed'}</Text>
        {v&&canDelete&&<IconButton label={t('Delete vehicle')} icon="trash-outline" loading={deleting}
          disabled={deleting||vehicleLocked} onPress={remove}/>}
      </View>
      {!!error && <Text accessibilityRole="alert" style={{color:p.dark?'#FFA79E':'#A12820'}}>{error}</Text>}
      {v&&<>
        <View style={[s.row,s.summary,{backgroundColor:p.card}]}>
          <VehicleSummary vehicle={v} unit={navigationOptions.unit} garage selected={profile.id===id}/>
        </View>
        {vehicleLocked&&<Text style={{color:p.muted,marginHorizontal:6}}>Vehicle editing is locked during your ride.</Text>}
        {canPairVehicle(id)&&<Connection id={id}/>}
        {!shared&&<VehicleLockControls vehicleId={id}/>}
        <RowGroup>
          <ActionRow title={shared?'Speed Limits':'Name & speed limits'} icon="speedometer-outline"
            onPress={()=>router.push(`/scooter/${id}/identity`)}/>
          {!shared&&<ActionRow separated title="Range & battery" icon="battery-half-outline"
            onPress={()=>router.push(`/scooter/${id}/range`)}/>}
          {!shared&&<ActionRow separated title="Icon & pictures" icon="images-outline"
            onPress={()=>router.push(`/scooter/${id}/appearance`)}/>}
          <ActionRow separated title="ETA tuning" icon="options-outline"
            onPress={()=>router.push(`/scooter/${id}/tuning`)}/>
        </RowGroup>
        {shared?<SharedVehicleStats/>:<>
          <RowGroup>
            <ActionRow title="Maintenance" icon="construct-outline" onPress={()=>router.push(`/scooter/${id}/maintenance`)}/>
            <ActionRow separated title="Vehicle performance" icon="stats-chart-outline" onPress={()=>router.push(`/scooter/${id}/analytics`)}/>
          </RowGroup>
          <VehicleCareNotice vehicleId={id}/>
        </>}
      </>}
    </ScrollView></FormViewport>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  page:{padding:18,gap:16,width:'100%',maxWidth:700,alignSelf:'center',paddingBottom:110},
  row:{flexDirection:'row',gap:12,alignItems:'center'},
  summary:{padding:16,borderRadius:22,borderCurve:'continuous'},
});

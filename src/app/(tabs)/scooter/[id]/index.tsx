import {phoneForm} from '../../../../components/KeyboardPage';
import VehicleSignalMeter from '../../../../components/VehicleSignalMeter';
import VehicleBatterySummary from '../../../../components/VehicleBatterySummary';
import VehicleCareNotice from '../../../../components/VehicleCareNotice';
import SharedVehicleStats from '../../../../components/SharedVehicleStats';
import { goBack } from '../../../../services/navigation';
import VehicleLockControls from '../../../../components/VehicleLockControls';
import {t} from '../../../../i18n/core';
import Text from '../../../../components/LocalizedText';
import React,{useState} from 'react';
import {useBluetoothVehicle} from '../../../../bluetooth/react';
import {bluetoothBridge} from '../../../../bluetooth/service';
import {canPairVehicle} from '../../../../bluetooth/policy';
import {Alert, Platform, ScrollView, View} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { VehicleIcon } from '../../../../components/VehicleSelector';
import { Button, IconButton, styles, usePalette } from '../../../../components/ui';
import { useStore } from '../../../../services/store';
export default function EditVehicle() {
  const { id } = useLocalSearchParams<{ id: string }>(), p = usePalette(), { vehicles, deleteVehicle, vehicleLocked } = useStore();
  const snapshot=useBluetoothVehicle(id);
  const paired=!!bluetoothBridge.association(id);
  const v = vehicles.find(v => v.id === id),[error,setError]=useState(''),[deleting,setDeleting]=useState(false);
  const remove = () => { const act = () => {setDeleting(true);void deleteVehicle(id).then(()=>router.replace('/scooter')).catch(e=>setError(e.message)).finally(()=>setDeleting(false));}; if (Platform.OS === 'web') { if (window.confirm('Delete this vehicle? Saved routes and recorded rides will remain.')) act(); } else Alert.alert('Delete vehicle?', 'Saved routes and recorded rides will remain.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: act }]); };
  return <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}><ScrollView {...phoneForm} contentContainerStyle={{ padding: 24, gap: 18, width: '100%', maxWidth: 700, alignSelf: 'center', paddingBottom: 90 }}><View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><IconButton label={t("Back to vehicles")} icon="chevron-back" onPress={() => goBack('/scooter')} /><Text style={[styles.title, { color: p.text, flex: 1 }]}>{v?.name || 'Vehicle removed'}</Text>{v && v.id !== 'sharing-scooter' && <IconButton label={t("Delete vehicle")} icon="trash-outline" disabled={deleting || vehicleLocked || vehicles.filter(v=>v.id !== 'sharing-scooter').length <= 1} onPress={remove} />}</View>{v && <><View style={[styles.card, { backgroundColor: p.card, alignItems: 'center' }]}><VehicleIcon vehicle={v} size={120} /><Text style={{ color: p.muted }}>{v.kind === 'ebike' ? 'E-bike' : 'E-scooter'}</Text><VehicleBatterySummary vehicleId={v.id}/></View>{vehicleLocked && <Text style={{ color: p.muted }}>Vehicle editing is locked during your ride.</Text>}{([{section:'maintenance',title:'Maintenance',icon:'construct-outline'},{section:'analytics',title:'Vehicle performance',icon:'stats-chart-outline'}, { section: 'bluetooth', title: paired?'Bluetooth Connection':'Add Bluetooth Pairing', icon: 'bluetooth-outline' }, { section: 'identity', title: id==='sharing-scooter'?'Speed Limits':'Name & speed limits', icon: 'speedometer-outline' }, { section: 'range', title: 'Range & battery', icon: 'battery-half-outline' }, { section: 'appearance', title: 'Icon & pictures', icon: 'images-outline' }, { section: 'tuning', title: 'ETA tuning', icon: 'options-outline' }] as const).filter(menu=>id==='sharing-scooter'?['identity','tuning'].includes(menu.section):menu.section!=='bluetooth' || canPairVehicle(id)).map(menu => <View key={menu.section} style={{gap:10}}>
    <Button title={t(menu.title)} icon={menu.icon} secondary onPress={() => router.push(`/scooter/${id}/${menu.section}`)} />
    {menu.section==='bluetooth'&&paired&&<VehicleSignalMeter id={id} snapshot={snapshot}/>}
  </View>)}</>}{!!error && <Text accessibilityRole="alert" style={{color:'#D75451'}}>{error}</Text>}{v?.id==='sharing-scooter'&&<SharedVehicleStats/>}{v&&<><VehicleCareNotice vehicleId={v.id}/><VehicleLockControls vehicleId={v.id}/></>}</ScrollView></SafeAreaView>;
}

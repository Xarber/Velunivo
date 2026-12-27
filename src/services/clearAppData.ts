import {forgetMapHint} from './initialMapLocation';
import {forgetBatteryMemory} from './lastBattery';
import {clearTracking} from './trackedPreferences';
import {clearPendingKeys} from '../bluetooth/accountKeyCache';
import {clearProximitySettings} from '../bluetooth/plugins/proximity';
import {clearVehiclePosition} from './vehiclePosition';
import {clearShfwStores} from '../bluetooth/plugins/useShfw';
import {stopAutomaticRideWake} from './automaticRideWake';
import {pluginStore} from '../plugins/store';
import {savedMemories,removeMemory,stopMemory} from './memories';
import {scratchMap} from './scratchMap';
import {saveDevicePair} from './devicePairState';
import {resetRoadPackCache} from './offlineRouting';
import {resetTransferIdentity} from './dataTransfer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {transferableKey} from '../core/dataStorage';
import {bluetoothBridge} from '../bluetooth/service';
import {associationStorage} from '../bluetooth/persistence';
import {setMapKey} from './mapSettings';
import {packs,deletePack} from './offline';
import {restoreGarage} from '../core/vehicles';
import {deletePhoto} from './vehiclePhotos';
import {refreshAppData} from './dataChange';
import {setLanguageChoice} from '../i18n/core';
/** Only Velunivo-owned storage and downloads. Call only after explicit in-app confirmation, outside a ride. */
export async function clearAppData(){
 await clearTracking();await stopAutomaticRideWake();await pluginStore.reset();await stopMemory();for(const memory of await savedMemories())await removeMemory(memory);
 await saveDevicePair(null);
 const garage=restoreGarage(await AsyncStorage.getItem('vehicles-v1'),null);
 await bluetoothBridge.disconnect();for(const a of await associationStorage.load())await bluetoothBridge.forget(a.vehicleId);await associationStorage.save([]);await setMapKey('');
 for(const pack of await packs())await deletePack(pack.id);
 await clearShfwStores();clearProximitySettings();clearPendingKeys();clearVehiclePosition();
 const keys=(await AsyncStorage.getAllKeys()).filter(k=>transferableKey(k)||['welcome-seen-v1','release-seen-v1','portable-installation-id-v1','velunivo-web-ble-associations-v1','velunivo-synced-stadia-key'].includes(k)||['developer-ideas-v1','backup-files-v1','automatic-sync-revisions-v1','sync-entity-edits-v1','account-ride-cache-v2'].includes(k)||k.startsWith('account-sync-success-v1:')||k.startsWith('account-pairing-permission-v1:')||k.startsWith('m365-ride-controls-v1:')||k.startsWith('m365-shfw-v1:')||k.startsWith('automatic-ride-')||k.startsWith('diagnostic-log-v1:')||k.startsWith('app-update-cache-v1:')||k.startsWith('backup-file-v1:')||k.startsWith('offline-routing-v1')||k==='app-plugins-v1'||k.startsWith('plugin-data-v1:'));
 await AsyncStorage.multiRemove(keys);
 await forgetBatteryMemory();await forgetMapHint();
 for(const photo of new Set(garage.vehicles.flatMap(v=>[...(v.photos||[]),...(v.photo?[v.photo]:[])])))deletePhoto(photo);
 await scratchMap.reload();resetRoadPackCache();resetTransferIdentity();setLanguageChoice('system');refreshAppData();
}

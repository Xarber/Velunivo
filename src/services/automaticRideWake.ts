import {requireOptionalNativeModule} from 'expo-modules-core';
import {diagnostic} from '../core/diagnosticEvents';
// SPDX-License-Identifier: AGPL-3.0-only
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {t} from '../i18n/core';
import {Platform} from 'react-native';
import {bluetoothBridge,proximityWake} from '../bluetooth/service';
import {AutomaticRideDetector} from '../core/automaticRide';
import {needsPairing} from '../core/vehicleActivity';
import {notifyRejectedPairing,notifyRideEvent} from './localNotifications';
import {retryRejectedPairing} from './ridingPrompt';
import {restoreBluetoothPreferences} from '../bluetooth/preferences';
import {isRideLocked} from './rideLock';
const TASK='velunivo-bluetooth-ride-wake-v1';
interface NativeWake {setRideActive(active:boolean):Promise<void>;configure(enabled:boolean,title:string,body:string,record:string,search:string):Promise<boolean>;status():Promise<string>}
const nativeWake=()=>Platform.OS==='ios'?requireOptionalNativeModule<NativeWake>('VelunivoRideWake'):null;
export async function setAutomaticRideWakeActivity(active:boolean){await nativeWake()?.setRideActive(active);}
async function configureNativeWake(enabled:boolean){const native=nativeWake();if(!native)return;await native.configure(enabled,t('Velunivo'),t('Movement detected. Open Velunivo to connect your scooter and record.'),t('Start recording'),t('Find destination'));diagnostic('automatic-ride','native-location-wake',JSON.parse(await native.status()));}

let checking=false,generation=0,pending:Promise<unknown>=Promise.resolve();
function serialize<T>(run:()=>Promise<T>){const next=pending.then(run,run);pending=next.catch(()=>{});return next;}
/** A geofence exit can wake an OS-terminated iOS process. It is only a hint:
 * a fresh authenticated Bluetooth speed is still required before notifying. */
if(!TaskManager.isTaskDefined(TASK))TaskManager.defineTask<{eventType:Location.GeofencingEventType}>(TASK,async({data,error})=>{
 if(error||data?.eventType!==Location.GeofencingEventType.Exit||checking||isRideLocked())return;
 checking=true;let release:(()=>void)|undefined;
 try{
  await proximityWake.resume();
  const [consent,raw,vehicleId]=await AsyncStorage.multiGet(['automatic-ride-consent-v1','navigation-v1','automatic-ride-vehicle-v1']);
  const settings=raw[1]?JSON.parse(raw[1]):{};
  if(consent[1]!=='true'||!settings.autoBluetoothRecording||!vehicleId[1])return;
  const previous=Number(await AsyncStorage.getItem('automatic-ride-alert-at-v1'))||0;
  if(Date.now()-previous<5*60*1000)return;
  await bluetoothBridge.ensureInitialized();
  // No picker or new devices. A confirmed credential rejection can retry the same verified scooter.
  if(!bluetoothBridge.association(vehicleId[1]))return;
  release=bluetoothBridge.acquire(vehicleId[1]);
  const detector=new AutomaticRideDetector();
  const found=await new Promise<boolean>(resolve=>{
   let done=false;const timer=setTimeout(()=>finish(false),20000);
   const finish=(value:boolean)=>{if(done)return;done=true;clearTimeout(timer);unsubscribe();resolve(value);};
   const inspect=()=>{
    const snapshot=bluetoothBridge.getSnapshot();
    if(needsPairing(snapshot,bluetoothBridge.association(vehicleId[1]!)))finish(false);
    else if(detector.accept(snapshot,vehicleId[1]!,Date.now()))finish(true);
   };
   const unsubscribe=bluetoothBridge.subscribe(inspect);inspect();
  });
  if(isRideLocked())return;
  if(!found){
   if(needsPairing(bluetoothBridge.getSnapshot(),bluetoothBridge.association(vehicleId[1]))&&
      await AsyncStorage.getItem('automatic-ride-consent-v1')==='true'){
    await notifyRejectedPairing(vehicleId[1]);
    const prefs=restoreBluetoothPreferences(await AsyncStorage.getItem('bluetooth-preferences-v1'));
    if(prefs.autoReconnect&&!prefs.simulateTelemetry)await retryRejectedPairing(vehicleId[1],true);
   }
   return;
  }
  // Re-read revocation before sending. Headless wake cannot rely on a mounted
  // React recorder, so use the honest notification fallback, not fake recording.
  if(await AsyncStorage.getItem('automatic-ride-consent-v1')!=='true')return;
  const queued=await notifyRideEvent('bluetooth-ride-detected','Looks like you’re riding',t('Tap to start recording your Bluetooth ride.'),'velunivo:///offline/record-trip');
  if(queued)await AsyncStorage.setItem('automatic-ride-alert-at-v1',String(Date.now()));
 }catch{/* The saved association survives a denied or interrupted approval. */}
 finally{release?.();checking=false;}
});
export function armAutomaticRideWake(vehicleId:string,coordinate?:readonly [number,number]){
 const token=generation;return serialize(async()=>{
 if(Platform.OS!=='ios'||!(await Location.getBackgroundPermissionsAsync()).granted)return;
 if(token!==generation||await AsyncStorage.getItem('automatic-ride-consent-v1')!=='true'||!bluetoothBridge.association(vehicleId))return;
 await configureNativeWake(true);
 const fix=coordinate?{coords:{longitude:coordinate[0],latitude:coordinate[1]}}:await Location.getLastKnownPositionAsync({maxAge:60000,requiredAccuracy:100});
 if(!fix||token!==generation||await AsyncStorage.getItem('automatic-ride-consent-v1')!=='true')return;
 await AsyncStorage.setItem('automatic-ride-vehicle-v1',vehicleId);
 await Location.startGeofencingAsync(TASK,[{identifier:'connected-vehicle-departure',latitude:fix.coords.latitude,longitude:fix.coords.longitude,radius:200,notifyOnEnter:false,notifyOnExit:true}]);
 });
}
export function stopAutomaticRideWake(){
 generation++;return serialize(async()=>{
 if(Platform.OS==='web')return;
 await configureNativeWake(false);
 if(await Location.hasStartedGeofencingAsync(TASK))await Location.stopGeofencingAsync(TASK);
 await AsyncStorage.removeItem('automatic-ride-vehicle-v1');
 });
}

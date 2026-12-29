import {readBluetoothStartup} from '../core/bluetoothStartup';
import {diagnostic} from '../core/diagnosticEvents';
import {startLiveElectrical} from '../services/liveElectrical';
import {startBatteryMemory} from '../services/lastBattery';
import {recordSettingEdits} from '../services/syncSettings';
import React,{createContext,useContext,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {AppState} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useStore} from '../services/store';
import {canPairVehicle} from './policy';
import {displaySnapshot,type DisplayInterest} from './displaySnapshot';
import {vehicleType} from './types';
import {bluetoothBridge,proximityWake} from './service';
import {BluetoothPreferences,defaultBluetoothPreferences,restoreBluetoothPreferences,setBluetoothPreferencesSnapshot} from './preferences';
const Context=createContext<{preferences:BluetoothPreferences;update:(p:Partial<BluetoothPreferences>)=>void;ready:boolean;associationsReady:boolean}>({preferences:defaultBluetoothPreferences,update:()=>{},ready:false,associationsReady:false});
export function BluetoothProvider({children}:{children:React.ReactNode}){
 const {navigationOptions:n,profile,vehicles,ready:garageReady}=useStore();
 const ids=vehicles.map(v=>v.id).sort().join('|');
 const initializationFailed=useRef(false),preferencesLoaded=useRef(false);
 const [associationsReady,setAssociationsReady]=useState(false);
 const [preferences,setPreferences]=useState(defaultBluetoothPreferences),[ready,setReady]=useState(false);
 const associatedDevice=useSyncExternalStore(bluetoothBridge.subscribe,()=>bluetoothBridge.association(profile.id)?.device.id ?? '',()=> '');
 useEffect(()=>{if(ready && preferencesLoaded.current && garageReady && preferences.autoReconnect && associatedDevice && canPairVehicle(profile.id) && !(n.developerMode && preferences.simulateTelemetry))return bluetoothBridge.acquire(profile.id);},[ready,garageReady,preferences.autoReconnect,preferences.simulateTelemetry,n.developerMode,profile.id,associatedDevice]);

 useEffect(()=>{
  if(ready&&garageReady&&associationsReady)proximityWake.adopt();
 },[ready,garageReady,associationsReady]);
 useEffect(()=>{startBatteryMemory();startLiveElectrical();let cancelled=false;
  void readBluetoothStartup(()=>AsyncStorage.getItem('bluetooth-preferences-v1'),()=>bluetoothBridge.ensureInitialized()).then(result=>{
   if(cancelled)return;
   if(result.preferencesAvailable){preferencesLoaded.current=true;setPreferences(restoreBluetoothPreferences(result.rawPreferences));}
   initializationFailed.current=!result.associationsReady;setAssociationsReady(!initializationFailed.current);
   if(initializationFailed.current)diagnostic('bluetooth','startup-storage-unavailable');
   setReady(true);
  });
  const sub=AppState.addEventListener('change',state=>{
   if(state!=='active')return;
   if(initializationFailed.current)void bluetoothBridge.ensureInitialized().then(()=>{initializationFailed.current=false;if(!cancelled)setAssociationsReady(true);bluetoothBridge.foreground();}).catch(()=>diagnostic('bluetooth','foreground-storage-unavailable'));
   else bluetoothBridge.foreground();
  });return()=>{cancelled=true;sub.remove();};},[]);
 useEffect(()=>{if(ready && garageReady)void bluetoothBridge.retainVehicles(ids.split('|')).catch(console.warn);},[ids,ready,garageReady]);
 useEffect(()=>{if(!ready || !garageReady)return;let cancelled=false;const run=async()=>{const snapshot=bluetoothBridge.getSnapshot();if(n.developerMode && preferences.simulateTelemetry && canPairVehicle(profile.id)){if(!snapshot.simulated || snapshot.vehicleId!==profile.id){await bluetoothBridge.disconnect();if(!cancelled)await bluetoothBridge.simulate(profile.id,vehicleType(profile.kind));}}else if(snapshot.simulated)await bluetoothBridge.stopSimulation(snapshot.vehicleId===profile.id && canPairVehicle(profile.id));};void run().catch(console.warn);return()=>{cancelled=true;};},[ready,garageReady,n.developerMode,preferences.simulateTelemetry,profile.id,profile.kind]);
 useEffect(()=>{setBluetoothPreferencesSnapshot(preferences);bluetoothBridge.autoReconnect=preferencesLoaded.current&&preferences.autoReconnect;if(ready&&preferencesLoaded.current)void AsyncStorage.setItem('bluetooth-preferences-v1',JSON.stringify(preferences)).catch(()=>{});},[preferences,ready]);
 return <Context.Provider value={{preferences,ready,associationsReady,update:p=>{preferencesLoaded.current=true;void recordSettingEdits({...Object.fromEntries(Object.entries(p).filter(([key])=>key!=='visible'&&key!=='schema').map(([key,value])=>['bluetooth.'+key,value as boolean])),...Object.fromEntries(Object.entries(p.visible||{}).map(([key,value])=>['bluetooth.visible.'+key,value!]))}).catch(console.warn);setPreferences(v=>({...v,...p,visible:p.visible?{...v.visible,...p.visible}:v.visible}));}}}>{children}</Context.Provider>;
}
export const useBluetoothPreferences=()=>useContext(Context);
export function useBluetoothVehicle(vehicleId:string,active=false){const {ready}=useBluetoothPreferences();useEffect(()=>{if(active && ready)return bluetoothBridge.acquire(vehicleId);},[vehicleId,active,ready]);return useSyncExternalStore(bluetoothBridge.subscribe,bluetoothBridge.getSnapshot,bluetoothBridge.getSnapshot);}
/** A ride owns a lease, not a per-screen connection. It need not rerender on every packet. */
export function useBluetoothLease(vehicleId:string,active:boolean){const {ready}=useBluetoothPreferences();useEffect(()=>{if(active && ready){return bluetoothBridge.acquire(vehicleId);}},[vehicleId,active,ready]);}

const noDisplaySubscription = () => () => {};
export function useBluetoothDisplay(vehicleId: string, interest: DisplayInterest) {
  const snapshot = useMemo(() => displaySnapshot(bluetoothBridge.getSnapshot, vehicleId, interest), [vehicleId, interest]);
  return useSyncExternalStore(interest ? bluetoothBridge.subscribe : noDisplaySubscription, snapshot, snapshot);
}

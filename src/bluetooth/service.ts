import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppState,Platform} from 'react-native';
import {restorePlaces} from '../core/places';
import {diagnostic} from '../core/diagnosticEvents';
import {isRideLocked,subscribeRideLock} from '../services/rideLock';
import {notifyRideNotice} from '../services/rideNotice';
import {requestParkingLocation} from '../services/parkingLocation';
import {parkingUncertain,lockNotConfirmed} from '../services/parkingNotice';
import {watchWalking} from '../services/proximitySteps';
import {beginParkingWindow} from '../services/parkingWindow';
import {onVehiclePosition,recentVehiclePosition,recentWalking} from '../services/vehiclePosition';
import {getProximityStore,savedProximity} from './plugins/proximity';
import {installProximityMonitor} from './plugins/proximityMonitor';
import {createProximityWake} from './plugins/proximityWake';
import {restoreBluetoothPreferences} from './preferences';
import {storeFor} from './plugins/shfwStore';
import {shfwJournal} from './plugins/shfwStorage';
import * as Crypto from 'expo-crypto';
import { BluetoothVehicleBridge } from './bridge';
import { PluginRegistry } from './registry';
import { XiaomiM365Plugin } from './plugins/XiaomiM365Plugin';
import { SimulatorPlugin } from './plugins/SimulatorPlugin';
import { transport } from './transport';
import {takePendingKey} from './accountKeyCache';
import { associationStorage,syncedCredentialAccessEnabled } from './persistence';
export const registry=new PluginRegistry().register(XiaomiM365Plugin).register(SimulatorPlugin);
export const bluetoothBridge=new BluetoothVehicleBridge(registry,transport,associationStorage,n=>Crypto.getRandomBytes(n),shfwJournal,
  id=>takePendingKey(id,syncedCredentialAccessEnabled),storeFor);
// Includes automatically re-established connections. Discovery never starts a recovery.
bluetoothBridge.subscribe(()=>{
 const id=bluetoothBridge.getSnapshot().vehicleId;
 if(id)bluetoothBridge.shfw(id)?.start();
});

const report=(event:string)=>diagnostic('airlock',event,{application:AppState.currentState});
export const proximityWake=createProximityWake(bluetoothBridge,{
  background:()=>Platform.OS==='ios'&&AppState.currentState==='background',
  async vehicle(){
    const [[,raw],[,garage]]=await AsyncStorage.multiGet(['bluetooth-preferences-v1','vehicles-v1']);
    const prefs=restoreBluetoothPreferences(raw);
    if(!prefs.autoReconnect||prefs.simulateTelemetry||!garage)return;
    const {vehicles,activeId}=JSON.parse(garage);
    if(typeof activeId==='string'&&Array.isArray(vehicles)&&vehicles.some(v=>v?.id===activeId))return activeId;
  },
  preferences:savedProximity,
  report,
});
if(Platform.OS!=='web'){
  // Use only existing wakes. During suspension the protocol's regular JS
  // timer may not tick. poll() is serialized, rate limited and read-only.
  const resumeControls=()=>{
    const {vehicleId,state}=bluetoothBridge.getSnapshot();
    if(vehicleId&&state==='connected')void bluetoothBridge.shfw(vehicleId)?.poll();
  };
  if(Platform.OS==='ios')onVehiclePosition(()=>{
    if(AppState.currentState==='background')resumeControls();
  });
  let lastStateChange=Date.now(),reported=false;
  AppState.addEventListener('change',state=>{
    lastStateChange=Date.now();reported=false;
    if(state==='background')void proximityWake.resume();
    if(state==='active'||state==='background')resumeControls();
  });
  installProximityMonitor(bluetoothBridge,{
    signal(timestamp){
      // A cached foreground reading is not evidence of background delivery.
      if(reported||timestamp<=lastStateChange||AppState.currentState!=='background')return;
      reported=true;report('background-signal-received');
    },
    foreground:()=>AppState.currentState==='active',
    background:()=>AppState.currentState==='background',
    beginWindow:()=>beginParkingWindow(report),
    onWake(listener){
      const onState=AppState.addEventListener('change',state=>{
        if(state==='active'||state==='background')listener(state);
      });
      const offPosition=onVehiclePosition(()=>{
        if(AppState.currentState==='background')listener('location');
      });
      const offRestore=transport.observeRestoration?.(()=>listener('restore'));
      return ()=>{onState.remove();offPosition();offRestore?.();};
    },
    store:getProximityStore,
    riding:isRideLocked,
    onRideChange:subscribeRideLock,
    position:recentVehiclePosition,
    steps:watchWalking,
    walking:recentWalking,
    lostUnlocked:lockNotConfirmed,
    refreshPosition:requestParkingLocation,
    uncertain:parkingUncertain,
    places:async()=>restorePlaces(await AsyncStorage.getItem('places-v1')),
    failed:()=>notifyRideNotice({title:'Vehicle control failed',message:'The scooter did not confirm the lock change. Check it before leaving.'}),
    report,
  });
  transport.observeRestoration?.(()=>{void proximityWake.resume();resumeControls();});
  // Independent of the automatic recording toggle. Uses an existing OS wake,
  // never registers an additional location watcher or requests permissions.
  void proximityWake.resume();
}

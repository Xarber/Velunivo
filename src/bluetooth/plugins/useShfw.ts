// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect, useRef, useSyncExternalStore} from 'react';
import {bluetoothBridge} from '../service';
import type {Fix} from '../../core/types';
import {notifyRideNotice} from '../../services/rideNotice';
import {readEvidence, WheelEvidence, WheelSampler} from './shfwCalibration';
import {ShfwPreferences, readPreferences} from './shfwPreferences';
import {shfwKey} from './shfwStorage';
import {SunsetTrigger} from './shfwSunset';
import type {Pro2Controls} from './pro2Controls';

interface LocalState {
  preferences:ShfwPreferences;
  evidence?:WheelEvidence;
  ready:boolean;
  saving:boolean;
  error?:string;
}
const idle:LocalState={preferences:readPreferences(null),ready:false,saving:false};

function createStore(serial:string) {
  let state=idle, dirty=0;
  let load:Promise<void>|undefined;
  let persistence=Promise.resolve();
  const listeners=new Set<()=>void>();
  function update(patch:Partial<LocalState>) {
    state={...state,...patch};
    listeners.forEach(fn=>fn());
  }
  async function initialize(){
    try {
      const [preferences,calibration]=await Promise.all([shfwKey(serial,'preferences'),shfwKey(serial,'calibration')]);
      const [prefs,evidence]=await Promise.all([AsyncStorage.getItem(preferences),AsyncStorage.getItem(calibration)]);
      update({preferences:readPreferences(prefs),evidence:readEvidence(evidence),ready:true,error:undefined});
    } catch {update({error:'Could not read scooter controls.'});}
  }
  function flush() {
    if (!dirty) return persistence;
    dirty=0;
    const evidence=state.evidence;
    persistence=persistence.then(async()=>{
      const key=await shfwKey(serial,'calibration');
      if (evidence) await AsyncStorage.setItem(key,JSON.stringify(evidence));
      else await AsyncStorage.removeItem(key);
    }).catch(()=>{dirty++; update({error:'Could not save scooter controls.'});});
    return persistence;
  }
  return {
    subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};},
    getSnapshot:()=>state,
    open(){
      if (!state.ready && !load) load=initialize().finally(()=>{load=undefined;});
    },
    async save(patch:Partial<ShfwPreferences>) {
      if (!state.ready || state.saving) return false;
      const next=readPreferences(JSON.stringify({...state.preferences,...patch}));
      update({saving:true,error:undefined});
      try {
        await AsyncStorage.setItem(await shfwKey(serial,'preferences'),JSON.stringify(next));
        update({preferences:next});
        return true;
      } catch {
        update({error:'Could not save scooter controls.'});
        return false;
      } finally {update({saving:false});}
    },
    record(evidence:WheelEvidence){
      update({evidence});
      if (++dirty>=6 || evidence.ratios.length===1) void flush();
    },
    reset(){
      update({evidence:undefined});
      dirty++;
      void flush();
    },
    flush,
  };
}
const stores=new Map<string,ReturnType<typeof createStore>>();
function storeFor(serial:string) {
  let store=stores.get(serial);
  if (!store){store=createStore(serial);stores.set(serial,store);}
  return store;
}
export async function clearShfwStores() {
  await Promise.all([...stores.values()].map(s=>s.flush()));
  stores.clear();
}
const noSubscription=()=>()=>{};
const noController=()=>undefined;
const noSettings=()=>idle;
export function useShfw(vehicleId:string) {
  const hardware=useSyncExternalStore(bluetoothBridge.subscribe,()=>bluetoothBridge.shfw(vehicleId),noController);
  const state=useSyncExternalStore(hardware?.subscribe??noSubscription,hardware?.getSnapshot??noController,noController);
  const serial=useSyncExternalStore(bluetoothBridge.subscribe,()=>bluetoothBridge.association(vehicleId)?.identity.serial,noController);
  const store=serial?storeFor(serial):undefined;
  const local=useSyncExternalStore(store?.subscribe??noSubscription,store?.getSnapshot??noSettings,noSettings);
  useEffect(()=>{store?.open();},[store]);
  const diameter=state?.diameter;
  useEffect(()=>{
    if (diameter && local.evidence && local.evidence.diameter!==diameter) store?.reset();
  },[store,diameter,local.evidence]);
  return {hardware,state,store,local};
}

const rides=new Map<string,SunsetTrigger>();
export function requestRideLights(vehicleId:string, hardware:Pro2Controls) {
  rides.get(vehicleId)?.manual(Date.now());
  return hardware.lights(()=>rides.has(vehicleId) && bluetoothBridge.shfw(vehicleId)===hardware);
}

/** Uses only the active ride's existing GPS stream, never an extra watcher. */
export function useShfwRide(active:boolean, vehicleId:string, fix:Fix|null) {
  const lastFix=useRef<Fix|null>(null);
  useEffect(()=>{lastFix.current=fix;},[fix]);
  const tick=useRef<(()=>void)|null>(null);
  useEffect(()=>{
    if (!active) return;
    let live=true;
    const began=Date.now(),sunset=new SunsetTrigger();
    let sampler=new WheelSampler(),previous:Pro2Controls|undefined;
    let store:ReturnType<typeof createStore>|undefined;
    let lastTimestamp=0,diameter:number|undefined;
    rides.set(vehicleId,sunset);
    const check=()=>{
      const hardware=bluetoothBridge.shfw(vehicleId);
      const serial=bluetoothBridge.association(vehicleId)?.identity.serial;
      if (!hardware || !serial || !live) return;
      if (previous!==hardware) {
        void store?.flush();
        previous=hardware;
        store=storeFor(serial);
        store.open();
        sampler=new WheelSampler();
        lastTimestamp=0;
      }
      const state=hardware.getSnapshot(), local=store?.getSnapshot(), current=lastFix.current, now=Date.now();
      if (!store || !local?.ready || state.status!=='ready' || state.busy || state.recovery ||
          !state.checkedAt || now-state.checkedAt>30000 || !current || current.timestamp<began-1000) return;
      if (local.preferences.autoLights && sunset.due(current,now)) {
        const allowed=()=>live && !!store?.getSnapshot().preferences.autoLights && bluetoothBridge.shfw(vehicleId)===hardware;
        void hardware.lights(allowed).then(()=>{
          if (live) notifyRideNotice({title:'Lights requested',message:'Check both lights. Use the scooter button to switch them off.'});
        }).catch(()=>{
          if (live) notifyRideNotice({title:'Check your lights',message:'Could not confirm the light command. Check the scooter and its light preference.'});
        });
      }
      if (!local.preferences.calibration || !state.diameter || current.timestamp<=lastTimestamp) return;
      const speed=bluetoothBridge.getSnapshot().fields.speed;
      if (!speed || speed.timestamp<current.timestamp-1000) return;
      lastTimestamp=current.timestamp;
      if (diameter!==state.diameter) {
        sampler=new WheelSampler();
        diameter=state.diameter;
      }
      if (local.evidence && local.evidence.diameter!==diameter) store.reset();
      const evidence=sampler.accept(current,speed,store.getSnapshot().evidence??{diameter,ratios:[]},now);
      if (evidence) store.record(evidence);
    };
    tick.current=check;
    const unsubscribe=bluetoothBridge.subscribe(check);
    const timer=setInterval(check,30000);
    check();
    return ()=>{
      live=false;
      tick.current=null;
      clearInterval(timer);
      unsubscribe();
      if (rides.get(vehicleId)===sunset) rides.delete(vehicleId);
      void store?.flush();
    };
  },[active,vehicleId]);
  useEffect(()=>{tick.current?.();},[fix]);
}

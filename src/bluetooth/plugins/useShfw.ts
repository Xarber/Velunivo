// SPDX-License-Identifier: AGPL-3.0-only
import {storeFor,idle,createStore} from './shfwStore';
import {useEffect, useRef, useSyncExternalStore} from 'react';
import {bluetoothBridge} from '../service';
import type {Fix} from '../../core/types';
import {notifyRideNotice} from '../../services/rideNotice';
import {WheelSampler} from './shfwCalibration';
import {RideProfileStart} from './rideProfiles';
import {SunsetTrigger} from './shfwSunset';
import type {Pro2Controls} from './pro2Controls';
export {clearShfwStores} from './shfwStore';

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
    const began=Date.now(),sunset=new SunsetTrigger(),initial=new RideProfileStart(began);
    let sampler=new WheelSampler(),previous:Pro2Controls|undefined;
    let store:ReturnType<typeof createStore>|undefined;
    let lastTimestamp=0,diameter:number|undefined;
    let stopWaiting:(()=>void)|undefined;
    rides.set(vehicleId,sunset);
    const check=()=>{
      const hardware=bluetoothBridge.shfw(vehicleId);
      const serial=bluetoothBridge.association(vehicleId)?.identity.serial;
      if (!hardware || !serial || !live) return;
      if (previous!==hardware) {
        void store?.flush();
        stopWaiting?.();
        previous=hardware;
        // The controller can finish its initial profile read after the last
        // BLE publication. Start as soon as it is ready, even without GPS.
        if(initial.pending(Date.now())){
          stopWaiting=hardware.subscribe(()=>{
            if(live&&previous===hardware&&initial.pending(Date.now()))check();
          });
        }
        store=storeFor(serial);
        void store.open()?.then(()=>{if(live&&previous===hardware)check();});
        sampler=new WheelSampler();
        lastTimestamp=0;
      }
      const state=hardware.getSnapshot(), local=store?.getSnapshot(), current=lastFix.current, now=Date.now();
      if(store&&local?.ready&&!local.saving){
        const desired=initial.take(local.preferences,state,bluetoothBridge.getSnapshot().fields.charging?.value===true,now);
        if(!initial.pending(now)){stopWaiting?.();stopWaiting=undefined;}
        if(desired){
          const bound=store;
          const allowed=()=>{
            const current=bound.getSnapshot();
            return live&&initial.withinWindow(Date.now())&&bluetoothBridge.shfw(vehicleId)===hardware&&
              !current.saving&&current.preferences.autoProfile&&current.preferences.primaryProfile===desired;
          };
          void hardware.selectProfile(desired,allowed).catch(()=>{
            if(live)notifyRideNotice({title:'Profile change not confirmed',message:'Could not confirm the starting profile. Check the scooter before riding.'});
          });
          return;
        }
      }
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
      stopWaiting?.();
      unsubscribe();
      if (rides.get(vehicleId)===sunset) rides.delete(vehicleId);
      void store?.flush();
    };
  },[active,vehicleId]);
  useEffect(()=>{tick.current?.();},[fix]);
}

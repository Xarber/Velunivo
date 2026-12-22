// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect,useSyncExternalStore} from 'react';
import {Platform} from 'react-native';
import type {SavedPlace} from '../../core/places';
import {isRideLocked} from '../../services/rideLock';
import {notifyRideNotice} from '../../services/rideNotice';
import {recentVehiclePosition} from '../../services/vehiclePosition';
import {bluetoothBridge} from '../service';
import {lockSpeedAllowed} from './m365ControlPolicy';
import {shfwKey} from './shfwStorage';
import {canAct,isTrustedStop,Position,ProximityDetector,ProximitySettings,readProximity,signalReading} from './proximityPolicy';

type Entry={value:ProximitySettings;ready:boolean;saving:boolean;error?:string};
const empty:Entry={value:readProximity(null),ready:false,saving:false};
function makeEntry(serial:string) {
  let active=empty;
  let task:Promise<void>|undefined;
  const listeners=new Set<()=>void>();
  function update(patch:Partial<Entry>){
    active={...active,...patch};listeners.forEach(listener=>listener());
  }
  async function load(){
    if(active.ready)return;
    task ??= shfwKey(serial,'proximity').then(key=>AsyncStorage.getItem(key))
      .then(raw=>update({value:readProximity(raw),ready:true,error:undefined}))
      .catch(()=>update({error:'Could not read scooter controls.'})).finally(()=>{task=undefined;});
    await task;
  }
  async function save(settings:ProximitySettings){
    if(!active.ready||active.saving)return;
    update({saving:true,error:undefined});
    try{
      const value=readProximity(JSON.stringify(settings));
      await AsyncStorage.setItem(await shfwKey(serial,'proximity'),JSON.stringify(value));
      update({value,saving:false});
    }catch{update({saving:false,error:'Could not save scooter controls.'});}
  }
  return {get:()=>active,load,save,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener);};}};
}
const entries=new Map<string,ReturnType<typeof makeEntry>>();
function getEntry(serial:string){
  let entry=entries.get(serial);
  if(!entry){entry=makeEntry(serial);entries.set(serial,entry);}
  return entry;
}
export function clearProximitySettings(){entries.clear();}
export async function savedProximity(serial:string) {
  const entry=getEntry(serial);
  await entry.load();
  if(!entry.get().ready)throw new Error('Could not read scooter controls.');
  return entry.get().value;
}

const noSubscription=()=>()=>{};
const placeholder=()=>empty;
export function useProximitySettings(serial?:string){
  const store=serial?getEntry(serial):undefined;
  const state=useSyncExternalStore(store?.subscribe??noSubscription,store?.get??placeholder,placeholder);
  useEffect(()=>{void store?.load();},[store]);
  return {state,store};
}

/** Observe an existing authenticated connection only. Never connect, scan, or
 * wake the app just for proximity. The native session owns the paced RSSI reads. */
export function useProximity(id:string|undefined,inRide:boolean,places:readonly SavedPlace[]){
  const session=id?bluetoothBridge.verifiedM365(id):undefined;
  const {state,store}=useProximitySettings(Platform.OS==='web'?undefined:session?.identity.serial);
  useEffect(()=>{
    const settings=state.value;
    if(!id||!session?.setProximityMonitoring||inRide||!store||state.saving||
       !(settings.lockFar||settings.unlockNear))return;
    const detector=new ProximityDetector();
    let live=true,busy=false,parked:Position|undefined;
    session.setProximityMonitoring(true);
    function inspect(){
      if(!id||!session||!store||!live||busy)return;
      const snapshot=bluetoothBridge.getSnapshot();
      if(bluetoothBridge.verifiedM365(id)!==session||isRideLocked()){detector.reset();parked=undefined;return;}
      const signal=signalReading(snapshot,id,Date.now(),3500);
      if(!signal||!lockSpeedAllowed(snapshot))parked=undefined;
      else if(signal.value>=-74)parked=recentVehiclePosition(snapshot.connectedAt??Infinity)??parked;
      const action=detector.observe(snapshot,id);
      if(!action||!(action==='lock'?settings.lockFar:settings.unlockNear))return;
      function eligible(){
        if(!id||!store||!action||!live||store.get()!==state||isRideLocked()||
           bluetoothBridge.verifiedM365(id)!==session)return false;
        const latest=bluetoothBridge.getSnapshot();
        if(!canAct(latest,id,action))return false;
        const position=parked&&Date.now()-parked.timestamp<=30000?parked:recentVehiclePosition(latest.connectedAt??Infinity);
        return action!=='lock'||!isTrustedStop(settings,places,position,true);
      }
      if(!eligible())return;
      busy=true;
      void bluetoothBridge.setLocked(id,action==='lock',eligible).catch(()=>{
        if(live)notifyRideNotice({title:'Vehicle control failed',message:'The scooter did not confirm the lock change. Check it before leaving.'});
      }).finally(()=>{busy=false;});
    }
    const unsubscribe=bluetoothBridge.subscribe(inspect);
    return ()=>{live=false;unsubscribe();session.setProximityMonitoring?.(false);};
  },[session,id,inRide,places,state,store]);
}

// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect,useSyncExternalStore} from 'react';
import {shfwKey} from './shfwStorage';
import {ProximitySettings,readProximity} from './proximityPolicy';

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
export function getProximityStore(serial:string){
  let entry=entries.get(serial);
  if(!entry){entry=makeEntry(serial);entries.set(serial,entry);}
  return entry;
}
export function clearProximitySettings(){entries.clear();}
export async function savedProximity(serial:string) {
  const entry=getProximityStore(serial);
  await entry.load();
  if(!entry.get().ready)throw new Error('Could not read scooter controls.');
  return entry.get().value;
}

const noSubscription=()=>()=>{};
const placeholder=()=>empty;
export function useProximitySettings(serial?:string){
  const store=serial?getProximityStore(serial):undefined;
  const state=useSyncExternalStore(store?.subscribe??noSubscription,store?.get??placeholder,placeholder);
  useEffect(()=>{void store?.load();},[store]);
  return {state,store};
}

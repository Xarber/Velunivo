// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {readEvidence,WheelEvidence} from './shfwCalibration';
import {ShfwPreferences,readPreferences} from './shfwPreferences';
import {shfwKey} from './shfwStorage';
import {extendedRange,LimitKey,normalMaximum,validLimit} from './stationaryLimits';

interface LocalState {
  preferences:ShfwPreferences;
  evidence?:WheelEvidence;
  ready:boolean;
  saving:boolean;
  error?:string;
}
export const idle:LocalState={preferences:readPreferences(null),ready:false,saving:false};

export function createStore(serial:string) {
  let state=idle, dirty=0;
  let stored=idle.preferences;
  function effective(){return {...stored,...extendedRange.current(serial,stored)};}
  const removeRangeListener=extendedRange.subscribe(()=>update({preferences:effective()}));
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
      stored=readPreferences(prefs);
      update({preferences:effective(),evidence:readEvidence(evidence),ready:true,error:undefined});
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
    dispose:removeRangeListener,
    async setThreshold(key:LimitKey,value:number){
      if(!state.ready||state.saving||!validLimit(value,extendedRange.maximum()))return false;
      if(value>normalMaximum)return extendedRange.setOverride(serial,key,value);
      if(!await this.save({[key]:value}))return false;
      return extendedRange.setOverride(serial,key,value);
    },
    open(){
      if (!state.ready && !load) load=initialize().finally(()=>{load=undefined;});
      return load;
    },
    async save(patch:Partial<ShfwPreferences>) {
      if (!state.ready || state.saving) return false;
      const next=readPreferences(JSON.stringify({...stored,...patch}));
      update({saving:true,error:undefined});
      try {
        await AsyncStorage.setItem(await shfwKey(serial,'preferences'),JSON.stringify(next));
        stored=next;
        update({preferences:effective()});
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
export function storeFor(serial:string) {
  let store=stores.get(serial);
  if (!store){store=createStore(serial);stores.set(serial,store);}
  return store;
}
export async function clearShfwStores() {
  await Promise.all([...stores.values()].map(s=>s.flush()));
  for(const store of stores.values())store.dispose();
  stores.clear();
  extendedRange.set(false);
}

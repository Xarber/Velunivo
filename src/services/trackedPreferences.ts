// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {AccountStatus} from './accountSync';

type Enrollment={on:boolean;last?:number;error?:string};
type State={account?:string;binding?:string;ready:boolean;devices:Record<string,Enrollment>};
const empty:State={ready:false,devices:{}};
let state=empty,epoch=0,write=Promise.resolve();
const listeners=new Set<()=>void>();
const prefix='account-tracked-v1:';
export const trackingState=()=>state;
export function subscribeTracking(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};}
function update(next:State){state=next;for(const listener of listeners)listener();}
export function resetTracking(){epoch++;update(empty);}

export async function activateTracking(status:AccountStatus){
  const {account,binding}=status;
  if(!account||!binding||!status.signedIn||!status.canTrack||!status.canSync){resetTracking();return;}
  if(state.ready&&state.binding===binding&&state.account===account)return;
  const token=++epoch;
  update({...empty,account,binding});
  await write;
  try{
    const raw=await AsyncStorage.getItem(prefix+account);
    if(token!==epoch)return;
    const input=JSON.parse(raw||'{}');
    const devices:State['devices']={};
    for(const [handle,record] of Object.entries(input)){
      const row=record as Enrollment;
      if(/^[a-f0-9]{64}$/.test(handle)&&typeof row?.on==='boolean')
        devices[handle]={on:row.on,last:Number.isSafeInteger(row.last)&&row.last!>0?row.last:undefined};
    }
    update({account,binding,devices,ready:true});
  }catch{if(token===epoch)update({...empty,account,binding});}
}

function save(binding:string,handle:string,change:(old:Enrollment)=>Enrollment){
  const revision=epoch;
  const enabled=()=>!!binding&&state.ready&&state.binding===binding&&epoch===revision;
  const task=write.then(async()=>{
    if(!enabled())throw new Error('401');
    const old=state.devices[handle]??{on:false};
    const devices={...state.devices,[handle]:change(old)};
    const stored=JSON.stringify(devices,['on','last',...Object.keys(devices)]);
    await AsyncStorage.setItem(prefix+state.account,stored);
    if(enabled()){
      const current=state.devices[handle];
      // A newer opt-out must not be briefly undone by an in-flight receipt.
      if(current!==old&&current?.on===false&&devices[handle].on)return;
      update({...state,devices});
    }
  });
  write=task.catch(()=>{});
  return task;
}

export function selectTracking(binding:string,handle:string,on:boolean){
  if(!on&&state.binding===binding&&state.devices[handle]){
    update({...state,devices:{...state.devices,[handle]:{on:false,last:state.devices[handle].last}}});
  }
  return save(binding,handle,old=>({on,last:old.last}));
}
export function trackingResult(binding:string,handle:string,at?:number,error?:string){
  if(state.binding!==binding||!state.devices[handle]?.on)return Promise.resolve();
  if(error){
    update({...state,devices:{...state.devices,[handle]:{...state.devices[handle],error}}});
    return Promise.resolve();
  }
  return save(binding,handle,old=>old.on?{on:true,last:at}:old);
}

export async function clearTracking(){
  resetTracking();
  await write;
  const keys=(await AsyncStorage.getAllKeys()).filter(key=>key.startsWith(prefix));
  if(keys.length)await AsyncStorage.multiRemove(keys);
}

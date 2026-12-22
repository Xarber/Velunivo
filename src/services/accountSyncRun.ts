// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppState,Platform} from 'react-native';
import {request,syncSummaries,type AccountStatus} from './accountSync';
import {requireAccount,syncAccountArchive} from './accountArchive';
import {activateTracking} from './trackedPreferences';
import {clearPendingKeys} from '../bluetooth/accountKeyCache';
import {syncScooterPairings} from './accountPairings';
import {isRideLocked} from './rideLock';

const key=(account:string)=>'account-sync-success-v1:'+account;
const listeners=new Set<()=>void>();
const finished=new Set<(error?:unknown)=>void>();
const results=new Map<string,number>();
type State={running:boolean;account?:string;progress?:number;error?:string;last?:number};
let state:State={running:false},pending:Promise<void>|undefined;
function set(value:State){state=value;for(const listener of listeners)listener();}
export const accountSyncState=()=>state;
export function subscribeAccountSync(listener:()=>void){
  listeners.add(listener);return ()=>{listeners.delete(listener);};
}
export function observeAccountSync(listener:(error?:unknown)=>void){
  finished.add(listener);return ()=>{finished.delete(listener);};
}
export async function lastAccountSync(account:string){
  const time=Number(await AsyncStorage.getItem(key(account)));
  return results.get(account)??(Number.isFinite(time)&&time>0&&time<=Date.now()?time:undefined);
}
export function canRunAccountSync(){
  return !isRideLocked()&&AppState.currentState!=='background'&&
    (Platform.OS!=='web'||(document.visibilityState==='visible'&&navigator.onLine));
}

/** Explicit Sync now and the foreground worker share a single pass. A receipt
 * only belongs to one account and is written after all enabled categories. */
export function runAccountSync(expectedAccount?:string){
  if(pending)return pending;
  pending=run(expectedAccount).finally(()=>{pending=undefined;});
  return pending;
}
async function run(expectedAccount?:string){
  let account=expectedAccount;
  set({running:true,account});
  try{
    if(!canRunAccountSync())throw new Error(isRideLocked()?'423':'offline');
    const status:AccountStatus=await (await request('status?renew=1')).json();
    await activateTracking(status);
    if(!status.signedIn||!status.canSync||!status.account||!status.binding||
       (expectedAccount&&status.account!==expectedAccount)){
      clearPendingKeys();
      if(expectedAccount)throw new Error('401');
      set({running:false});return;
    }
    account=status.account;
    set({running:true,account,progress:0});
    let failure:unknown,ridesFailed=false;
    const synced=await syncAccountArchive(status,portion=>set({running:true,account,progress:portion*.8}),
      (category,error)=>{failure??=error;if(category==='recorded-rides')ridesFailed=true;});
    if(!canRunAccountSync())throw new Error('423');
    if(synced.has('vehicles'))await syncScooterPairings(status);
    else clearPendingKeys();
    set({running:true,account,progress:.85});
    // Never overwrite shared aggregates with a partial ride import.
    const summaries=ridesFailed?0:await syncSummaries(status,synced.get('recorded-rides'));
    if(failure)throw failure;
    if(!synced.size&&!summaries)throw new Error('disabled');
    set({running:true,account,progress:.95});
    await requireAccount(status);
    const last=Date.now();
    await AsyncStorage.setItem(key(account),String(last));
    results.set(account,last);
    set({running:false,account,last});
    for(const listener of finished)listener();
  }catch(error){
    const reason=error instanceof Error?error.message:'error';
    if(reason==='401'||reason==='403')clearPendingKeys();
    set({running:false,account,error:reason});
    if(!['disabled','423'].includes(reason))for(const listener of finished)listener(error);
  }
}

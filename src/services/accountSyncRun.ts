// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppState,Platform} from 'react-native';
import {request,syncSummaries,type AccountStatus} from './accountSync';
import {requireAccount,syncAccountArchive} from './accountArchive';
import {activateTracking} from './trackedPreferences';
import {clearPendingKeys} from '../bluetooth/accountKeyCache';
import {syncScooterPairings} from './accountPairings';
import {isRideLocked} from './rideLock';
import {diagnostic} from '../core/diagnosticEvents';
import {syncFailure,type SyncFailure,type SyncStep} from '../core/accountSyncStatus';

const key=(account:string)=>'account-sync-success-v1:'+account;
const listeners=new Set<()=>void>();
const finished=new Set<(error?:unknown)=>void>();
const results=new Map<string,number>();
type State=SyncStep&{running:boolean;account?:string;progress?:number;error?:string;at?:number;last?:number};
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
  let account=expectedAccount,progress:number|undefined,failure:SyncFailure|undefined;
  let step:SyncStep={};
  function show(next:SyncStep,value?:number){
    if(step.category===next.category&&step.stage===next.stage&&progress===value)return;
    step=next;
    progress=value;
    set({running:true,account,progress,...step});
  }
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
    show({},0);
    let ridesFailed=false;
    const synced=await syncAccountArchive(status,portion=>show(step,portion*.8),
      (category,error)=>{
        const issue=syncFailure(error,{...step,category},progress);
        diagnostic('account-sync','category-failed',issue);
        failure??=issue;
        if(category==='recorded-rides')ridesFailed=true;
      },next=>show(next,progress));
    if(!canRunAccountSync())throw new Error('423');
    if(synced.has('vehicles')){
      show({category:'pairings'},.8);
      await syncScooterPairings(status);
    }else clearPendingKeys();
    show({category:'summaries'},.85);
    // Never overwrite shared aggregates with a partial ride import.
    const summaries=ridesFailed?0:await syncSummaries(status,synced.get('recorded-rides'));
    if(failure)throw new Error(failure.error);
    if(!synced.size&&!summaries)throw new Error('disabled');
    show({stage:'finishing'},.95);
    await requireAccount(status);
    const last=Date.now();
    await AsyncStorage.setItem(key(account),String(last));
    results.set(account,last);
    set({running:false,account,last});
    for(const listener of finished)listener();
  }catch(error){
    const issue=syncFailure(error,step,progress);
    if(issue.error==='401'||issue.error==='403')clearPendingKeys();
    const paused=['disabled','423'].includes(issue.error);
    const result=paused||issue.error==='401'?issue:failure??issue;
    set({running:false,account,...result});
    if(!paused){
      if(result!==failure)diagnostic('account-sync','sync-failed',result);
      for(const listener of finished)listener(new Error(result.error));
    }
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {rideTransport,type RideSyncStage} from '../core/rideTransport';
import {accountArchiveBytes} from '../core/accountArchive';
import {createRideCatalog} from '../core/rideCatalog';
import {syncIndexedRideHistory} from '../core/rideIndexSync';
import {estimateArchiveBytes} from './accountArchiveSizes';
import {accountRequest} from './accountSession';
import {validateRevisions,withSyncQueue} from './automaticSync';
import {rideEditEpoch,refreshAppData} from './dataChange';
import {installationId} from './dataTransfer';
import {readEntityEdits} from './entityEdits';
import {exclusiveRideEdit,recordedRides,rideSamples} from './rideHistory';
import {isRideLocked} from './rideLock';

export async function syncRideHistory(binding:string,enabled:()=>Promise<boolean>,
    guard:()=>Promise<void>,progress:(fraction:number)=>void,stage?:(phase:RideSyncStage)=>void,onSkipped?:(count:number)=>void){
  const active=async()=>{
    if(isRideLocked())throw new Error('423');
    if(!await enabled())throw new Error('403');
  };
  const remote=rideTransport(binding,active,accountRequest,{stage});
  let edited=false;
  try{
    return await syncIndexedRideHistory(remote,(report,attempt)=>withSyncQueue(async()=>{
      stage?.('preparing');
      const epoch=rideEditEpoch();
      const check=()=>{
        if(isRideLocked())throw new Error('423');
        if(epoch!==rideEditEpoch())throw new Error('409');
      };
      return createRideCatalog({
        storage:AsyncStorage,allowPartial:true,refreshHashes:attempt>0,installation:await installationId(),edits:await readEntityEdits(),
        summaries:await recordedRides(),samples:rideSamples,validateRevisions,
        exclusive:fn=>withSyncQueue(()=>exclusiveRideEdit(fn)),check,beforeApply:active,
        onChange(){edited=true;},
      },report);
    }),guard,progress,async old=>{
      // Retain interoperability with older clients for small histories.
      const remaining=1_400_000-(old?accountArchiveBytes(old):0);
      return remaining>0&&await estimateArchiveBytes('recorded-rides',remaining)<remaining;
    },onSkipped);
  }finally{if(edited)refreshAppData();}
}

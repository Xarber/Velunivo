// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {discardIncompleteRide,inspectIncompleteRides,type IncompleteRide} from '../core/incompleteRides';
import {withSyncQueue} from './automaticSync';
import {exclusiveRideEdit} from './rideHistory';
import {exclusiveEntityEdits} from './entityEdits';
import {isRideLocked} from './rideLock';
import {rideEditEpoch,refreshAppData} from './dataChange';

function guard(signal?:AbortSignal){
  const initial=rideEditEpoch();
  return ()=>{
    if(signal?.aborted||isRideLocked()||initial!==rideEditEpoch())throw Error('changed');
  };
}
export function reviewIncompleteRides(progress:(value:number)=>void,signal?:AbortSignal){
  return inspectIncompleteRides(AsyncStorage,guard(signal),progress);
}
export async function removeLocalFragments(item:IncompleteRide){
  const check=guard();
  const bytes=await withSyncQueue(()=>exclusiveRideEdit(()=>exclusiveEntityEdits(()=>
    discardIncompleteRide(AsyncStorage,item,check))));
  refreshAppData();
  return bytes;
}

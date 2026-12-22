// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {applyMatchedKey} from '../core/accountPairings';
import type {ScooterKey} from '../../server/shared/pairingData';
import type {AssociationStorage} from './bridge';
import {createBrowserAssociationStorage} from './browserAssociations';
import {browserVault,browserKeyAvailable} from './browserKeyVault';

const secure=createBrowserAssociationStorage(AsyncStorage,browserVault());
let pending:Promise<unknown>=Promise.resolve();
function serialized<T>(task:()=>Promise<T>){
  const next=pending.then(task,task);
  pending=next.catch(()=>{});
  return next;
}
export const associationStorage:AssociationStorage={
  load:()=>serialized(()=>secure.load()),
  save:records=>serialized(()=>secure.save(records)),
};
// Web consent is for signed-in sync only. It never allows a plain file export.
export async function lockedCredentialAccessEnabled(){return false;}
export const syncedCredentialAccessEnabled=browserKeyAvailable;
export async function setLockedCredentialAccess(_enabled:boolean){throw new Error('Locked credential access is available on iOS only.');}
export function storeSyncedKeys(keys:ScooterKey[],valid:()=>boolean){
  return serialized(async()=>{
    if(!valid()||!await browserKeyAvailable())throw new Error('403');
    const current=await secure.load(),byId=new Map(keys.map(k=>[k.vehicleId,k]));
    const next=current.map(a=>applyMatchedKey(a,byId.get(a.vehicleId)));
    if(!valid())throw new Error('403');
    if(next.some((a,i)=>a!==current[i]))await secure.save(next);
  });
}

// SPDX-License-Identifier: AGPL-3.0-only
import {Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {associationStorage,syncedCredentialAccessEnabled,storeSyncedKeys} from '../bluetooth/persistence';
import {bluetoothBridge} from '../bluetooth/service';
import {clearPendingKeys,pairingVersion,stagePendingKeys} from '../bluetooth/accountKeyCache';
import {accountKeys,pairedGarage,scooterKeySyncAllowed} from '../core/accountPairings';
import {restoreGarage} from '../core/vehicles';
import {reconcileAccountData,validRevision} from '../core/accountReconcile';
import {canonicalJson} from '../core/canonicalJson';
import {mergePairingData,parsePairingData,type PairingData} from '../../server/shared/pairingData';
import {categoryEnabled,requireAccount} from './accountArchive';
import type {AccountStatus} from './accountSync';
import {accountRequest} from './accountSession';
import {installationId} from './dataTransfer';
import {isRideLocked} from './rideLock';

const key=(account:string)=>'account-pairing-permission-v1:'+account;
export async function accountPairingPreference(account:string){
  const value=await AsyncStorage.getItem(key(account));
  return Platform.OS==='web'?value==='on':value!=='off';
}
export async function setAccountPairingPreference(account:string,enabled:boolean){
  clearPendingKeys();
  await AsyncStorage.setItem(key(account),enabled?'on':'off');
}

export async function removeCloudPairings(status:AccountStatus){
  if((Platform.OS!=='ios'&&!(Platform.OS==='web'&&status.webPairingAccess))||!status.binding||!status.account)throw new Error('403');
  await setAccountPairingPreference(status.account,false);
  const headers={'X-Sync-Binding':status.binding,'X-Pairing-Consent':'enabled'};
  try{
    const {revision}=await (await accountRequest('pairings?metadata=1',{headers})).json();
    if(!validRevision(revision))throw new Error('502');
    await accountRequest('pairings',{method:'DELETE',headers:{...headers,'If-Match':'"'+revision+'"'}});
  }catch(error){if((error as Error).message!=='404')throw error;}
}

export async function syncScooterPairings(status:AccountStatus){
  const ios=Platform.OS==='ios',browser=Platform.OS==='web'&&status.webPairingAccess===true;
  if((!ios&&!browser)||!status.signedIn||!status.binding||!status.account||!status.canSync||!status.portableSync){
    clearPendingKeys();return;
  }
  const account=status.account,version=pairingVersion();
  const valid=()=>!isRideLocked()&&version===pairingVersion();
  const allowed=async()=>valid()&&scooterKeySyncAllowed(ios,await syncedCredentialAccessEnabled(),
    await categoryEnabled(status,'vehicles',0),await AsyncStorage.getItem(key(account)),browser)&&valid();
  if(!await allowed()){clearPendingKeys();return;}
  const headers={'X-Sync-Binding':status.binding,'X-Pairing-Consent':'enabled'};
  const raw=await AsyncStorage.getItem('vehicles-v1');
  if(!raw)return;
  const vehicles=pairedGarage(restoreGarage(raw,null),await installationId());
  if(!vehicles.size){clearPendingKeys();return;}
  const local=async()=>accountKeys(await associationStorage.load(),vehicles);
  // A different device may have just added a vehicle. Never prune its keys
  // merely because this installation has not fetched the latest garage yet.
  const result=await reconcileAccountData<PairingData>({
    allowed,local,
    async read(){
      try{
        const {revision,data}=await (await accountRequest('pairings',{headers})).json();
        return {revision,data:parsePairingData(data)};
      }catch(error){
        if((error as Error).message!=='404')throw error;
        return null;
      }
    },
    equal:async(a,b)=>canonicalJson(a)===canonicalJson(b),
    async merge(remote){
      return mergePairingData(await local(),remote,new Set([...vehicles.keys(),...remote.keys.map(k=>k.vehicleId)]));
    },
    skipEmptyCreate:data=>data.keys.length===0,
    async write(revision,data){
      return (await accountRequest('pairings',{method:'PUT',headers:{...headers,
        'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:JSON.stringify(data)})).json();
    },
  });
  if(!result||!await allowed())return;
  await requireAccount(status);
  if(!await allowed())return;
  const keys=result.data.keys.flatMap(k=>{
    const vehicleId=vehicles.get(k.vehicleId);
    return vehicleId?[{...k,vehicleId}]:[];
  });
  await bluetoothBridge.ensureInitialized();
  await storeSyncedKeys(keys,valid);
  if(!valid())return;
  bluetoothBridge.acceptSyncedKeys(keys);
  stagePendingKeys(keys.filter(k=>!bluetoothBridge.association(k.vehicleId)),browser?async()=>{
    // Recheck the cookie-bound grant after the user has selected a radio.
    // Other tabs may have signed out or revoked permission in the meantime.
    const current:AccountStatus=await (await accountRequest('status')).json();
    if(!current.signedIn||!current.canSync||!current.webPairingAccess||!current.portableSync||
       current.binding!==status.binding||current.account!==account||!await allowed())throw new Error('403');
    return true;
  }:undefined);
}

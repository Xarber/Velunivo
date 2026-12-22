// SPDX-License-Identifier: AGPL-3.0-only
import type {Association} from '../bluetooth/types';
import type {Garage} from './vehicles';
import {parsePairingData,type ScooterKey} from '../../server/shared/pairingData';

export function scooterKeySyncAllowed(nativeIOS:boolean,protectedStorage:boolean,vehicles:boolean,
    preference:string|null,browserGrant=false){
  if(!protectedStorage||!vehicles)return false;
  return nativeIOS?preference!=='off':browserGrant&&preference==='on';
}

export function pairedGarage(garage:Garage,installation:string){
  const toLocal=new Map<string,string>();
  for(const v of garage.vehicles){
    if(v.kind!=='escooter'||v.id==='sharing-scooter')continue;
    const id=['default-scooter','legacy-vehicle'].includes(v.id)?'vehicle-'+installation+'-'+v.id:v.id;
    toLocal.set(id,v.id);
  }
  return toLocal;
}

export function accountKeys(records:Association[],ids:Map<string,string>){
  const toAccount=new Map([...ids].map(([portable,local])=>[local,portable]));
  return parsePairingData({schema:1,keys:records.flatMap(a=>{
    const vehicleId=toAccount.get(a.vehicleId),serial=a.identity.serial,miToken=a.credentials?.miToken;
    if(!vehicleId||!serial||!miToken||a.simulated||a.pluginId!=='xiaomi-m365-v1'||
       a.vehicleType!=='electric_scooter')return [];
    return [{vehicleId,serial,miToken,associatedAt:a.associatedAt}];
  }).sort((a,b)=>a.vehicleId<b.vehicleId?-1:1)});
}

/** A synced token cannot make a different local peripheral trusted. */
export function applyMatchedKey(a:Association,key:ScooterKey|undefined):Association{
  if(!key||a.simulated||a.vehicleType!=='electric_scooter'||a.pluginId!=='xiaomi-m365-v1'||
    a.vehicleId!==key.vehicleId||a.identity.serial!==key.serial||
    a.associatedAt>key.associatedAt||a.associatedAt===key.associatedAt&&(a.credentials?.miToken??'')>=key.miToken)return a;
  return {...a,associatedAt:key.associatedAt,credentials:{...a.credentials,miToken:key.miToken}};
}

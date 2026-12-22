// SPDX-License-Identifier: AGPL-3.0-only
import type {AssociationStorage} from './bridge';
import type {Association} from './types';
import type {browserVault} from './browserKeyVault';
interface BrowserStorage {getItem(key:string):Promise<string|null>;setItem(key:string,value:string):Promise<unknown>;}
const key='velunivo-web-ble-associations-v1';
export function createBrowserAssociationStorage(storage:BrowserStorage,vault?:ReturnType<typeof browserVault>):AssociationStorage {
  return {
    async load(){
      const raw=await storage.getItem(key);
      if(!raw)return [];
      const protectedValue=vault?.sealed(raw);
      // A missing decryption key or damaged envelope must never be treated
      // as an empty garage and overwritten on the next save.
      const plain=protectedValue&&vault?await vault.recover(raw):raw;
      let records:unknown;
      try{records=JSON.parse(plain);}
      catch{if(protectedValue)throw new Error('Cannot open pairings');return [];}
      if(!Array.isArray(records))return [];
      if(vault&&!protectedValue&&records.length){
        // Failure leaves the previous local associations intact.
        await storage.setItem(key,await vault.protect(plain));
      }
      return records.filter((a):a is Association=>!!a&&a.schema===1&&typeof a.vehicleId==='string'&&
        typeof a.pluginId==='string'&&typeof a.device?.id==='string').map(a=>({...a,device:{...a.device,
          manufacturerData:a.device.manufacturerData?Uint8Array.from(Object.values(a.device.manufacturerData)):undefined}}));
    },
    async save(records){
      const json=JSON.stringify(records.map(a=>({...a,device:{...a.device,serviceData:undefined}})));
      await storage.setItem(key,vault&&records.length?await vault.protect(json):json);
    },
  };
}

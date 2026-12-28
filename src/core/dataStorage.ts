import {resetLocalPaces} from './paceWindowCache';
export interface DataStorage {getAllKeys():Promise<readonly string[]>;multiGet(keys:string[]):Promise<readonly (readonly [string,string|null])[]>;multiSet(entries:[string,string][]):Promise<unknown>;multiRemove(keys:string[]):Promise<unknown>;}
export const transferableKey=(key:string)=>['exploration-progress-v1','scratch-map-v1','sync-setting-edits-v1','vehicles-v1','profile-v1','places-v1','navigation-v1','ui-language-v1','bluetooth-preferences-v1','routes-v1','route-library-ids-v2','ride-history-ids-v1'].includes(key)||/^(route-library-v2:|ride-summary-v1:|ride-samples-v1:)/.test(key);
/** Validate/build everything first. Recover a partial storage write without touching credentials or unrelated keys. */
export async function commitDataEntries(storage:DataStorage,entries:[string,string][],
  scope?:(key:string)=>boolean,guard?:()=>Promise<void>,localRevisions:boolean|'cleanup'=false){
 // Only the internal per-ride transaction may commit generated revisions.
 // External backups are restricted to transferableKey, including on rollback.
 const accepts=(key:string)=>(transferableKey(key)||localRevisions&&key==='automatic-sync-revisions-v1'||localRevisions==='cleanup'&&['sync-entity-edits-v1','account-ride-cache-v2'].includes(key))&&(!scope||scope(key));
 if(entries.some(([key])=>!accepts(key)))throw new Error('Invalid backup storage key.');
 const stored=await storage.getAllKeys();
 const keys=stored.filter(accepts);
 const isTrack=(key:string)=>key.startsWith('ride-samples-v1:')||key.startsWith('ride-summary-v1:');
 const replacesRides=entries.some(([key])=>isTrack(key))||keys.some(isTrack);

 // A replacement may carry new samples under the same ride ID. Include
 // device-only invalidation in the transaction, never in the accepted input.
 const reset=replacesRides?resetLocalPaces():[];
 for(const [key] of reset)if(stored.includes(key))keys.push(key);
 const writes=reset.length?[...reset,...entries]:entries;
 const rollback=await storage.multiGet(keys);
 const nextKeys=new Set(writes.map(([key])=>key));
 await guard?.();
 try {
  await storage.multiSet(writes);
  await storage.multiRemove(keys.filter(key=>!nextKeys.has(key)));
 }catch(error){
  const previous=new Set(keys);
  await storage.multiRemove(writes.map(([key])=>key).filter(key=>!previous.has(key)));
  await storage.multiSet(rollback.filter((pair):pair is readonly [string,string]=>pair[1]!==null).map(([key,value])=>[key,value]));
  throw error;
 }
}

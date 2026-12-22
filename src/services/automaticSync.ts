import {applyAccountArchive,archiveEntity,projectAccountArchive, type AccountArchive, type ArchiveKind} from '../core/accountArchive';
import {isRideLocked} from './rideLock';
import {readEntityEdits} from './entityEdits';
import {hashCanonical} from '../core/canonicalHash';
import {canonicalJson} from '../core/canonicalJson';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {sha256} from '@noble/hashes/sha2.js';import {bytesToHex,utf8ToBytes} from '@noble/hashes/utils.js';
import {automaticMerge,AutomaticEnvelope,Revisions,syncItems,syncDigestPayload} from '../core/automaticSync';
import {parseSyncEnvelope} from '../core/syncPrivateData';
import {installationId,exportSyncData,importSyncData,importAppData} from './dataTransfer';
import {dataEditEpoch,rideEditEpoch,refreshAppData} from './dataChange';
import {revisionKey as key} from '../core/rideCatalog';
const hash=(value:unknown)=>bytesToHex(sha256(utf8ToBytes(canonicalJson(value))));
async function exportInternal(allowPrivate=true,scope?:ArchiveKind):Promise<AutomaticEnvelope>{const data=await exportSyncData(allowPrivate,scope),edits=await readEntityEdits(),installation=await installationId();let old:Revisions={};try{old=JSON.parse(await AsyncStorage.getItem(key)||'{}');}catch{}const revisions:Revisions={...old};const present=new Set<string>();for(const [id,item] of syncItems(data.backup)){if(!archiveEntity(scope,id))continue;present.add(id);const digest=await hashCanonical(item),previous=old[id],edit=edits[id]??edits[id.replace('vehicle:vehicle-'+installation+'-','vehicle:')];const intrinsic='summary' in item?item.summary.endedAt??item.summary.lastFixAt??item.summary.startedAt:'savedAt' in item?item.savedAt??0:0;revisions[id]=previous?.hash===digest&&!previous.deleted?previous:{hash:digest,modifiedAt:edit?.modifiedAt??previous?.modifiedAt??intrinsic??0};}for(const [id,v] of Object.entries(old))if(archiveEntity(scope,id)&&!present.has(id)&&!v.deleted&&id!=='vehicle:sharing-scooter')revisions[id]={...v,deleted:true,modifiedAt:edits[id]?.modifiedAt??Date.now()};for(const [id,edit] of Object.entries(edits))if(archiveEntity(scope,id)&&edit.deleted){const portable=id.startsWith('vehicle:default-scooter')||id.startsWith('vehicle:legacy-vehicle')?id.replace('vehicle:','vehicle:vehicle-'+installation+'-'):id;if(!present.has(portable)&&(!revisions[portable]||edit.modifiedAt>=revisions[portable].modifiedAt))revisions[portable]={hash:'0'.repeat(64),modifiedAt:edit.modifiedAt,deleted:true};}await AsyncStorage.setItem(key,JSON.stringify(revisions));return {...data,revisions};}

export function automaticDigest(data:AutomaticEnvelope){return hash(syncDigestPayload(data));}
export const automaticDigestAsync=(data:AutomaticEnvelope)=>hashCanonical(syncDigestPayload(data));
export function validateRevisions(revisions:Revisions){if(!revisions||typeof revisions!=='object'||Object.entries(revisions).some(([id,v])=>id.length>250||!v||! /^[a-f0-9]{64}$/.test(v.hash)||!Number.isFinite(v.modifiedAt)||v.modifiedAt<0||v.deleted!==undefined&&typeof v.deleted!=='boolean'||v.modifiedAt>Date.now()+300000))throw new Error('Invalid automatic sync revisions.');}
async function importInternal(text:string,allowPrivate=true,refresh=true){const raw=JSON.parse(text) as AutomaticEnvelope,incoming=parseSyncEnvelope(text,allowPrivate);const revisions=raw.revisions;validateRevisions(revisions);const local=await exportInternal(allowPrivate),combined=automaticMerge(local,{...incoming,revisions});if(!allowPrivate)delete combined.privateData;if(await automaticDigestAsync(local)!==await automaticDigestAsync(combined)){await importSyncData(JSON.stringify(combined),'overwrite',allowPrivate);const stored=await exportSyncData(allowPrivate),anchored={...combined.revisions};for(const [id,item] of syncItems(stored.backup)){const revision=anchored[id];if(revision&&!revision.deleted)anchored[id]={...revision,hash:await hashCanonical(item)};}await AsyncStorage.setItem(key,JSON.stringify(anchored));if(refresh)refreshAppData();}}

let operation:Promise<unknown>=Promise.resolve();
function serialize<T>(fn:()=>Promise<T>):Promise<T>{const result=operation.catch(()=>{}).then(fn);operation=result;return result;}
export const withSyncQueue=serialize;
export const exportAutomaticSync=(allowPrivate=true)=>serialize(()=>exportInternal(allowPrivate));
export const importAutomaticSync=(text:string,allowPrivate=true,refresh=true)=>serialize(()=>importInternal(text,allowPrivate,refresh));


// Account updates share the peer sync queue and resolution rules, but only
// transfer and persist the enabled category. Re-read inside the queue to
// preserve edits made while the network request was in flight.
export const localAccountArchive=(category:ArchiveKind)=>serialize(async()=>
  projectAccountArchive(await exportInternal(false,category),category));

export const importAccountArchive=(incoming:AccountArchive,category:ArchiveKind,
  guard:()=>Promise<void>)=>serialize(async()=>{
  const clock=category==='recorded-rides'?rideEditEpoch:dataEditEpoch;
  const epoch=clock();
  const local=await exportInternal(false,category);
  const raw=applyAccountArchive(local,incoming,category);
  validateRevisions(raw.revisions);
  const validated=parseSyncEnvelope(JSON.stringify(raw),false);
  if(category==='recorded-rides'&&validated.backup.rides.some(r=>r.summary.status==='recording'))throw new Error('422');
  const combined=automaticMerge(local,{...validated,revisions:raw.revisions});
  const before=projectAccountArchive(local,category);
  const after=projectAccountArchive(combined,category);
  const digest=await hashCanonical(before);
  if(digest===await hashCanonical(after))return before;
  await guard();
  // Do not write a stale local copy if an edit or a ride started during merge.
  const current=projectAccountArchive(await exportInternal(false,category),category);
  if(await hashCanonical(current)!==digest)throw new Error('409');
  await importAppData(combined.backup,'overwrite',combined.settings,category,async()=>{
    await guard();
    if(epoch!==clock())throw new Error('409');
    if(isRideLocked())throw new Error('423');
  });
  const revisions={...combined.revisions};
  for(const [id,item] of syncItems(combined.backup)){
    if(!archiveEntity(category,id))continue;
    const r=revisions[id];
    if(r&&!r.deleted)revisions[id]={...r,hash:await hashCanonical(item)};
  }
  await AsyncStorage.setItem(key,JSON.stringify(revisions));
  if(!isRideLocked())refreshAppData();
  return projectAccountArchive({...combined,revisions},category);
});

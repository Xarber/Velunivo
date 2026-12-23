import AsyncStorage from '@react-native-async-storage/async-storage';
import { accountArchiveBytes, archiveEnabled, archiveKinds, type AccountArchive, type ArchiveKind } from '../core/accountArchive';
import { hashCanonical } from '../core/canonicalHash';
import { reconcileAccountData, type Revisioned } from '../core/accountReconcile';
import { localAccountArchive, importAccountArchive } from './automaticSync';
import {clearPendingKeys} from '../bluetooth/accountKeyCache';
import { accountRequest } from './accountSession';
import type {SyncStep} from '../core/accountSyncStatus';
import {estimateArchiveBytes} from './accountArchiveSizes';
import {syncRideHistory} from './accountRideHistory';
import { isRideLocked } from './rideLock';
import type { AccountStatus } from './accountSync';

const keyFor = (account: string, category: ArchiveKind) => `account-archive-v1:${account}:${category}`;
export async function archivePreferences(account: string) {
  const items = await AsyncStorage.multiGet(archiveKinds.map(category => keyFor(account, category)));
  return Object.fromEntries(archiveKinds.map((category, index) => [category, items[index]?.[1] ?? null])) as Record<ArchiveKind, string | null>;
}

export async function categoryEnabled(status: AccountStatus, category: ArchiveKind, bytes: number) {
  const preference = await AsyncStorage.getItem(keyFor(status.account!, category));
  return archiveEnabled(category, bytes, preference, status.portableSync === true);
}

export async function setArchiveEnabled(status: AccountStatus, category: ArchiveKind, enabled: boolean) {
  if (category==='vehicles'&&!enabled)clearPendingKeys();
  if (status.account) await AsyncStorage.setItem(keyFor(status.account, category), enabled ? 'on' : 'off');
}

let sharingBinding: string | undefined;
const published = new Map<ArchiveKind, string>();

async function refreshSharedArchive(status: AccountStatus, category: ArchiveKind, archive: AccountArchive) {
  if (category !== 'saved-places' && category !== 'exploration') return;
  if (isRideLocked() || !await categoryEnabled(status, category, accountArchiveBytes(archive))) return;
  const digest = await hashCanonical(archive.value);
  if (published.get(category) === digest) return;
  await accountRequest(`archive/${category}/sharing`, { method: 'POST', headers: { 'X-Sync-Binding': status.binding! } });
  if (sharingBinding === status.binding) published.set(category, digest);
}

export async function requireAccount(status: AccountStatus) {
  if(isRideLocked())throw new Error('423');
  const current: AccountStatus = await (await accountRequest('status')).json();
  if (!current.signedIn || !current.canSync || current.binding !== status.binding ||
      !current.account || current.account !== status.account) throw new Error('401');
  if(isRideLocked())throw new Error('423');
}

export async function syncAccountArchive(status: AccountStatus, progress = (_fraction:number)=>{},
    failed?:(category:ArchiveKind,reason:unknown)=>void,stage?:(step:SyncStep)=>void,onSkipped?:(count:number)=>void) {
  if (sharingBinding !== status.binding) { published.clear(); sharingBinding = status.binding; }
  const done = new Map<ArchiveKind, number>();
  if (!status.signedIn || !status.canSync || !status.account || !status.binding) return done;
  const preferences = await archivePreferences(status.account);
  const selected = archiveKinds.filter(category => archiveEnabled(category, 0, preferences[category], status.portableSync === true));
  const headers = { 'X-Sync-Binding': status.binding };
  let failure: unknown;
  for (const [index,category] of selected.entries()) {
    if(isRideLocked())throw new Error('423');
    try {
      stage?.({category});
      const path = 'archive/' + category;
      // An old grant can still have an explicit rides opt-in. Avoid
      // materializing an entire large library for the 8 MiB v1 endpoint.
      if(category==='recorded-rides'&&!status.portableSync){
        const maxLegacy=8*1024*1024;
        if(await estimateArchiveBytes(category,maxLegacy)>=maxLegacy)throw new Error('reauthorize');
      }
      if(category==='recorded-rides'&&status.portableSync){
        const enabled=()=>categoryEnabled(status,category,0);
        const revision=await syncRideHistory(status.binding,enabled,async()=>{
          await requireAccount(status);
          if(!await enabled())throw new Error('403');
        },f=>progress((index+f)/selected.length),phase=>stage?.({category,stage:phase}),onSkipped);
        if(revision===0)continue;
        if(!revision)stage?.({category});
        if(revision){
          done.set(category,revision);
          continue;
        }
      }
      let local = await localAccountArchive(category);
      let bytes = accountArchiveBytes(local);
      const allowed = async () => {
        if (isRideLocked()) throw new Error('423');
        return categoryEnabled(status,category,bytes);
      };
      const guard = async () => {
        await requireAccount(status);
        if (!await allowed()) throw new Error('403');
      };
      let first=true;
      const result = await reconcileAccountData<AccountArchive>({
        allowed,
        async read(){
          try { return await (await accountRequest(path, { headers })).json() as Revisioned<AccountArchive>; }
          catch (error) {
            if ((error as Error).message !== '404') throw error;
            return null;
          }
        },
        async local(){
          if(!first)local=await localAccountArchive(category);
          first=false;
          bytes=accountArchiveBytes(local);
          return local;
        },
        equal: async (a,b) => await hashCanonical(a)===await hashCanonical(b),
        async merge(remote){
          await guard();
          const merged=await importAccountArchive(remote,category,guard);
          bytes=accountArchiveBytes(merged);
          return merged;
        },
        async write(revision,archive){
          const response=await accountRequest(path, {
            method:'PUT', headers:{...headers,'Content-Type':'application/json','If-Match':'"'+revision+'"'},
            body:JSON.stringify(archive),
          });
          return response.json();
        },
      });
      if(result&&await allowed()){
        done.set(category,result.revision);
        await refreshSharedArchive(status,category,result.data);
      }
    } catch (error) {
      if(['401','423'].includes((error as Error).message))throw error;
      if(failed)failed(category,error);
      else failure ??= error;
    } finally { progress((index+1)/selected.length); }
  }
  if (failure) throw failure;
  return done;
}

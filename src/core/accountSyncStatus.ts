// SPDX-License-Identifier: AGPL-3.0-only
import type {ArchiveKind} from './accountArchive';
import type {RideSyncStage} from './rideTransport';

export type SyncSection=ArchiveKind|'pairings'|'summaries';
export type SyncStep={category?:SyncSection;stage?:RideSyncStage};
export type SyncFailure=SyncStep&{error:string;at?:number};

// Never keep a provider error body, record name, user ID, token or URL in
// status/diagnostics. The failed category and operation are enough to retry.
export function syncFailure(error:unknown,step:SyncStep,progress?:number):SyncFailure {
  const code=error instanceof Error?error.message:'';
  const safe=/^[45]\d{2}$/.test(code)||['disabled','offline','reauthorize','incomplete-rides','no-complete-rides'].includes(code)?code:
    code==='This is not a valid Velunivo backup.'?'invalid':
    error instanceof Error&&(error.name==='AbortError'||error.name==='TimeoutError')?'timeout':'unknown';
  return {...step,error:safe,at:progress===undefined?undefined:Math.round(100*progress)};
}

export function syncFailureMessage(code:string){
  switch(code){
    case '401':case 'reauthorize':return 'Sign in again to sync.';
    case '403':return 'Check the sync permissions for this category.';
    case '413':case '507':return 'Check available X-Center ID storage or reduce the selected data.';
    case '429':return 'Sync is temporarily limited. Velunivo will retry.';
    case '426':return 'Update Velunivo to sync this ride history.';
    case 'no-complete-rides':return 'No complete rides to sync. Review the recordings on this device.';
    case 'incomplete-rides':return 'Complete rides synced. Incomplete recordings were kept on this device.';
    case '409':case '412':return 'The data changed during sync. Velunivo will retry.';
    case '422':case 'invalid':return 'Some data could not be verified. Your local copy was kept.';
    case 'offline':case 'timeout':return 'Check your connection and try syncing again.';
    case '502':case '503':case '504':return 'X-Center ID is temporarily unavailable. Velunivo will retry.';
    default:return 'Some account data could not sync. Velunivo will retry.';
  }
}

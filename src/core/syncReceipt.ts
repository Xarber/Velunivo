// SPDX-License-Identifier: AGPL-3.0-only
export type SyncReceipt={last:number;skipped:number};

// Read older millisecond-only receipts. Counts never include ride identifiers.
export function readSyncReceipt(raw:string|null,now=Date.now()):SyncReceipt|undefined{
  if(!raw)return;
  try{
    const parsed:unknown=JSON.parse(raw);
    const value=typeof parsed==='number'?{last:parsed,skipped:0}:parsed as SyncReceipt;
    if(value&&Number.isSafeInteger(value.last)&&value.last>0&&value.last<=now&&
       Number.isSafeInteger(value.skipped)&&value.skipped>=0)return {last:value.last,skipped:value.skipped};
  }catch{/* No verified receipt. */}
}
export function writeSyncReceipt({last,skipped}:SyncReceipt){
  return skipped?JSON.stringify({last,skipped}):String(last);
}

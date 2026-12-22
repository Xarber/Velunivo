// SPDX-License-Identifier: AGPL-3.0-only
import {extractMapLink, mapLink} from '../../server/shared/mapLinks';

// Only a short-lived receipt goes into route history, never a shared address.
let latest: {id:string; at:number; url:string} | undefined;
export const mapInboxLifetime=300_000;

export function receiveMapLink(text:string, now=Date.now()) {
  const url=extractMapLink(text);
  if (!url) return '/share/maps';
  const id=now.toString(36)+'-'+Math.random().toString(36).slice(2);
  latest={id,at:now,url};
  return '/share/maps?receipt='+id;
}
export function lookupMapLink(receipt:unknown,now=Date.now()) {
  if(!latest||latest.id!==receipt)return;
  if(now<latest.at||now-latest.at>mapInboxLifetime){latest=undefined;return;}
  return latest.url;
}
export function forgetMapLink(receipt:unknown) {
  if(latest?.id===receipt)latest=undefined;
}
export function pendingMapLink(text:string,now=Date.now()) {
  try {
    const record = JSON.parse(text);
    if(typeof record?.url==='string' && mapLink(record.url) && Number.isFinite(record.createdAt)
      && record.createdAt<=now && now-record.createdAt<=mapInboxLifetime)return record.url as string;
  }catch{ /* Ignore incomplete handoffs. */ }
}

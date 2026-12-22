// SPDX-License-Identifier: AGPL-3.0-only
import {mapLink} from '../../server/shared/mapLinks';
import {invalidMapLink,parseMapsRoute} from '../core/sharedMaps';
import {resolveShareOrigin} from '../sharing/hostConfig';
import {requestJson} from './request';

export async function resolveMapRoute(input:string, signal:AbortSignal) {
  const link=mapLink(input);
  if(!link)throw new Error(invalidMapLink);
  if(!link.short)return parseMapsRoute(input);
  // Only short URLs need the broker. Never send the device location or session.
  const host=resolveShareOrigin(process.env.EXPO_PUBLIC_SHARE_ORIGIN,typeof window==='undefined'?undefined:window.location?.origin);
  const expanded=await requestJson(host+'/api/maps/resolve',{
    method:'POST',credentials:'omit',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({url:input})
  },8500).catch(()=>null);
  const final=expanded?.response.ok&&typeof expanded.body?.url==='string'?mapLink(expanded.body.url):undefined;
  if(!final||final.provider!==link.provider||final.short)throw new Error('Could not expand this link. Try again or share the full Maps URL.');
  return parseMapsRoute(final.url.href);
}

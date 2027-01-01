// SPDX-License-Identifier: AGPL-3.0-only
// Keep track data out of native route history and logging. Only the latest
// incoming share can be opened, matching the map extension handoff.
let current:{receipt:string; fragment:string; at:number}|undefined;
export function receiveTrack(url:URL, now=Date.now()){
  const receipt=now.toString(36)+'-'+Math.random().toString(36).slice(2);
  current=undefined;
  if (url.searchParams.get('v')!=='1' || !url.hash || url.hash.length>350_030)return '/share/route?v=1';
  current={receipt,fragment:url.hash.slice(1),at:now};
  return '/share/route?v=1&receipt='+receipt;
}
export function lookupTrack(receipt:unknown,now=Date.now()){
  if(!current||current.receipt!==receipt)return;
  if(now<current.at || now-current.at>300_000){current=undefined;return;}
  return current.fragment;
}
export function forgetTrack(receipt:unknown){
  if(current?.receipt===receipt)current=undefined;
}

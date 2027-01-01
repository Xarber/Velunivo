// SPDX-License-Identifier: AGPL-3.0-only
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {strFromU8, strToU8, unzlibSync, zlibSync} from 'fflate';
import {base64, unbase64} from '../core/base64';
import type {Journey} from '../core/places';
import type {Route} from '../core/types';
import {SHARE_ORIGIN} from './hostConfig';
import {trackPath, validCoordinate, validStops} from './routeTrack';

// The server receives only the page and version. Everything describing the
// trip stays in the fragment, visible to anyone given the link.
const maxRaw=1_500_000;
const maxEncoded=350_000;
const tooLarge='This route is too large for a link. Share it in a group ride instead.';
function checksum(bytes: Uint8Array) {
  // Detect accidental truncation or damage. This does not authenticate a sender.
  return bytesToHex(sha256(bytes)).slice(0,20);
}

export function routeLink(route: Route) {
  const track=trackPath(route);
  if (!track) throw new Error('This route cannot be shared as a track.');
  const raw=strToU8(JSON.stringify(track));
  if (raw.length>maxRaw) throw new Error(tooLarge);
  const bytes=zlibSync(raw,{level:5,mem:6});
  const encoded=base64(bytes).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
  if (encoded.length>maxEncoded) throw new Error(tooLarge);
  return `${SHARE_ORIGIN}/share/route?v=1#${raw.length}.${checksum(bytes)}.${encoded}`;
}

function readTrack(fragment:unknown): Journey | null {
  if(typeof fragment!=='string' || fragment.length>maxEncoded+29)return null;
  const match=/^([1-9]\d{0,6})\.([0-9a-f]{20})\.([a-zA-Z0-9_-]+)$/.exec(fragment);
  if(!match)return null;
  const size=Number(match[1]);
  if(size>maxRaw || match[3].length>maxEncoded)return null;
  try {
    const data=match[3].replace(/-/g,'+').replace(/_/g,'/');
    const compressed=unbase64(data.padEnd(Math.ceil(data.length/4)*4,'='));
    if(checksum(compressed)!==match[2])return null;
    const bytes=unzlibSync(compressed,{out:new Uint8Array(size+1)});
    if(bytes.length!==size)return null;
    const path=trackPath(JSON.parse(strFromU8(bytes)));
    if (!path) return null;
    const track:Route={...path,id:'shared-'+match[2],kind:'track',source:'gpx',
      name:'Shared route',details:{},warnings:['Shared route · check road access and local rules.']};
    return {sharedTrack:track,start:track.coordinates[0],end:track.coordinates.at(-1)!,
      startLabel:path.startLabel!,endLabel:path.endLabel!,stops:path.waypoints,requestedAt:0};
  } catch {
    return null;
  }
}

// A damaged or missing track must never silently become a new itinerary.
// Only links created before track sharing can fall back to endpoint planning.
export function readRouteLink(params:Record<string,unknown>, fragment:unknown=params['#']): Journey | null {
  if(params.v!==undefined)return params.v==='1'?readTrack(fragment):null;
  if(fragment)return null;
  const read=(raw:unknown)=>typeof raw==='string' && raw.length<=60 &&
    raw.split(',').every(n=>n.trim())?raw.split(',').map(Number):null;
  const start=read(params.start),end=read(params.end);
  if(!validCoordinate(start)||!validCoordinate(end))return null;
  let stops:Journey['stops'];
  if(params.stops!==undefined){
    if(typeof params.stops!=='string'||params.stops.length>5000)return null;
    try{
      const parsed:unknown=JSON.parse(params.stops);
      if(!validStops(parsed))return null;
      stops=parsed.map(({coordinate,label})=>({coordinate,label}));
    }catch{return null;}
  }
  return {start,end,stops,startLabel:typeof params.from==='string'?params.from.slice(0,200):'Ride start',
    endLabel:typeof params.to==='string'?params.to.slice(0,200):'Destination',requestedAt:0};
}

export function appRouteLink(journey:Journey,fragment:unknown) {
  if(journey.sharedTrack && typeof fragment==='string')return 'velunivo://share/route?v=1#'+fragment;
  const query=new URLSearchParams({start:journey.start.join(','),end:journey.end.join(','),
    from:journey.startLabel,to:journey.endLabel});
  if(journey.stops?.length)query.set('stops',JSON.stringify(journey.stops));
  return 'velunivo://share/route?'+query;
}

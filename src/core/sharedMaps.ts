// SPDX-License-Identifier: AGPL-3.0-only
import {mapLink} from '../../server/shared/mapLinks';
import {parseCoordinate} from './geo';
import type {RouteStop} from './itinerary';
import type {Journey,SavedPlace} from './places';
import type {AddressResult} from './addresses';
import type {Coord} from './types';

export type MapPoint = {label:string; coordinate?:Coord};
export type MapsRoute = {
  source?:MapPoint;
  stops:MapPoint[];
  destination:MapPoint;
  preferredKind?:'bike'|'car';
  unsupportedMode?:boolean;
};
export const invalidMapLink = 'Share an Apple Maps or Google Maps place or directions link.';
const pair = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)\s*,\s*[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/;
// Current location is a sentinel, never an address to pass to a geocoder.
const here = /^(?:(?:my|your|current|my current)[\s+-]+location|here|(?:la )?(?:mia |tua )?posizione(?: attuale| corrente)?|ma position(?: actuelle)?|position actuelle|(?:mi )?ubicaci[oó]n(?: actual)?|(?:mein|aktueller) standort|(?:minha )?localiza[cç][aã]o(?: atual)?)$/i;
function isCurrent(value:string) {
  return here.test(clean(value).replace(/\s+/g,' '));
}
function clean(value:string) {
  return value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
}

function point(raw:string, name = ''): MapPoint {
  const value=clean(raw);
  if (!value || value.length > 300 || /^(?:\w+:\/\/|place_id:|cid:|0x[0-9a-f]+:)/i.test(value))
    throw new Error(invalidMapLink);
  // Some maps attach a display label in parentheses after a coordinate.
  const labelled=/^([+\d.,\s-]+)\s*\((.+)\)$/.exec(value);
  const position=(labelled?.[1] || value).trim();
  if (pair.test(position)) {
    const coordinate=parseCoordinate(position);
    return {coordinate,label:clean(name || labelled?.[2] || position).slice(0,200)};
  }
  return {label:value};
}

function fromPath(segment:string) {
  return clean(decodeURIComponent(segment.replace(/\+/g,' ')));
}
function googleRoutePoints(path:string) {
  // /dir//B has no start. Keep that empty segment. A map viewport after
  // the stops is not part of the itinerary, even when it contains coords.
  const raw=path.split('/maps/dir/')[1]?.split('/') ?? [];
  const segments:string[]=[];
  for(const segment of raw) {
    if(segment.startsWith('@') || segment.startsWith('data=')) break;
    segments.push(fromPath(segment));
  }
  while(segments.length && !segments.at(-1))segments.pop();
  if(!segments.length)return [];
  // Prefer coordinates embedded for named stops, only when we can map
  // each pair unambiguously. Never assign a viewport to a destination.
  const pairs=[...path.matchAll(/!1d(-?[\d.]+)!2d(-?[\d.]+)/g)];
  const named=segments.filter(s=>s&&!isCurrent(s)&&!pair.test(s));
  let i=0;
  return segments.map(value=>{
    if(!value||isCurrent(value))return {label:''};
    if(!pair.test(value)&&pairs.length===named.length){
      const [,lon,lat]=pairs[i++];
      return point(lat+','+lon,value);
    }
    return point(value);
  });
}

export function parseMapsRoute(input:string):MapsRoute {
  const link=mapLink(input);
  if (!link || link.short)throw new Error(invalidMapLink);
  const {url,provider}=link,q=url.searchParams;
  const path=url.pathname;
  const mode=(q.get('travelmode')||q.get('mode')||q.get('dirflg')||'').toLowerCase();
  const routeMode=provider==='google'&&/\/maps\/dir\//.test(path) ? /!3e([01234])(?:!|$)/.exec(path)?.[1] : undefined;
  const travel=mode || routeMode;
  const preferredKind=travel && ['cycling','bicycling','b','1'].includes(travel)?'bike':
    travel && ['driving','d','0'].includes(travel)?'car':undefined;
  const source=q.get('source')||q.get('origin')||q.get('saddr')||'';
  const ends=q.has('destination')?q.getAll('destination'):q.getAll('daddr');
  const current=isCurrent(source)||q.get('source-place-id')==='my-location';
  let origin=source&&!current?point(source):undefined;
  let destination:MapPoint|undefined;
  let stops:MapPoint[]=[];
  if(ends.length){
    const destinations=ends.flatMap(value=>value.split(/\s+to:\s*/i));
    const last=destinations.pop()!;
    if(isCurrent(last)||q.get('destination-place-id')==='my-location')throw new Error(invalidMapLink);
    destination=point(last);
    // Apple puts the final destination before repeated waypoints. Place IDs
    // are metadata for the corresponding points, never additional stops.
    const intermediate:string[]=[];
    q.forEach((value,key)=>{
      if(key==='waypoint')intermediate.push(value);
      if(key==='waypoints')intermediate.push(...value.split('|'));
    });
    intermediate.push(...destinations);
    if(!origin && intermediate.length && isCurrent(intermediate[0]))intermediate.shift();
    stops=intermediate.map(value=>{
      const address=value.replace(/^via:/i,'');
      if(isCurrent(address))throw new Error(invalidMapLink);
      return point(address);
    });
  } else if (provider==='google' && path.includes('/maps/dir/')){
    const parts=googleRoutePoints(path);
    destination=parts.pop();
    if(parts.length)origin=parts.shift();
    if(origin&&!origin.label)origin=undefined;
    stops=parts;
  } else {
    const query=q.get('query')||q.get('q')||'';
    const name=q.get('name')||query||q.get('address')||'';
    if(provider==='apple'){
      const coordinate=q.get('coordinate')||q.get('ll');
      if(coordinate && pair.test(coordinate.trim()))destination=point(coordinate,name);
      else if(q.get('address')||name)destination=point(q.get('address')||name);
    }else{
      const title=fromPath(/\/maps\/(?:place|search)\/([^/]+)/.exec(path)?.[1]||'');
      const pin=/!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(path);
      if(pin)destination=point(pin[1]+','+pin[2],title||query);
      else if(query||title)destination=point(query||title);
    }
  }
  if(!destination?.label || stops.some(s=>!s.label))throw new Error(invalidMapLink);
  if(stops.length>12)throw new Error('Velunivo supports up to 12 intermediate stops.');
  return {source:origin,stops,destination,preferredKind,unsupportedMode:!!travel&&!preferredKind};
}

export function routePoints(route:MapsRoute) {
  return [...(route.source?[route.source]:[]),...route.stops,route.destination];
}

function labelKey(value:string) {
  return clean(value).normalize('NFKC').toLowerCase().replace(/[,\s]+/g,' ').trim();
}

/** Use the exact local alias or the provider's best result, without sending
 * saved places, GPS or other points in the journey to the search service. */
export async function resolveSharedAddress(text:string, places:readonly SavedPlace[],
  search:(query:string)=>Promise<AddressResult[]>):Promise<RouteStop|undefined>{
  const key=labelKey(text);
  if(!key||isCurrent(text))throw new Error(invalidMapLink);
  const local=places.filter(p=>labelKey(p.name)===key||labelKey(p.address)===key);
  if(local.length===1)return {coordinate:local[0].coordinate,label:local[0].name};
  const choices=(await search(text)).filter(p=>Array.isArray(p?.coordinate)&&p.coordinate.length===2&&
    p.coordinate.every(Number.isFinite)&&Math.abs(p.coordinate[0])<=180&&Math.abs(p.coordinate[1])<=85&&
    typeof p.label==='string'&&p.label.trim());
  const best=choices.find(p=>[p.label,p.address,p.name].some(v=>v&&labelKey(v)===key))??choices[0];
  return best&&{coordinate:best.coordinate,label:best.label};
}

export function importedJourney(route:MapsRoute, resolved:RouteStop[], now=Date.now()):Journey {
  const points=routePoints(route);
  if(resolved.length!==points.length||resolved.some(p=>!p || !p.label || p.coordinate.length!==2 ||
    !p.coordinate.every(Number.isFinite)||Math.abs(p.coordinate[0])>180||Math.abs(p.coordinate[1])>85))throw new Error(invalidMapLink);
  const destination=resolved.at(-1)!;
  // start is unused until the planner gets a real current fix.
  return {start:route.source?resolved[0].coordinate:destination.coordinate,
    startLabel:route.source?resolved[0].label:'Current location',startCurrent:!route.source,
    stops:resolved.slice(route.source?1:0,-1),end:destination.coordinate,endLabel:destination.label,
    preferredKind:route.preferredKind,requestedAt:now};
}

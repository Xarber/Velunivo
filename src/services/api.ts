import {Platform} from 'react-native';
import {offlineSearch,publicMapClient} from './publicMaps';
import {routePreferences,RoutePreferences} from '../core/routePreferences';
import {mapAreaName} from '../core/mapAreaName';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {offlineRoute,offlineAddresses} from './offlineRouting';
import {getLanguage} from '../i18n/core';
import { photonResults, AddressResult } from '../core/addresses';
import { Coord, Profile, Route } from '../core/types';
import { requestJson } from './request';
import { fromValhalla, valhallaRequest, valhallaAttributesRequest } from '../core/valhalla';
import { fromGraphHopper } from '../core/routing';
export type { AddressResult } from '../core/addresses';
export const serverUrl = process.env.EXPO_PUBLIC_ROUTING_URL ?? '';
async function onlineRoute(start: Coord, end: Coord, kind: 'bike' | 'car', profile: Profile,preferences:RoutePreferences={}): Promise<Route> {
  if (!serverUrl) {
    const q = valhallaRequest(start, end, kind, profile,getLanguage(),preferences), data = await publicJson('https://valhalla1.openstreetmap.de/route', q);
    const shape = data?.trip?.legs?.[0]?.shape; if (!shape) throw new Error('No route found');
    const attributes = await publicJson('https://valhalla1.openstreetmap.de/trace_attributes', valhallaAttributesRequest(shape, q)).catch(error => ({ verificationError: error instanceof Error ? error.message : 'Road verification unavailable' }));
    return fromValhalla(data, attributes, kind, Math.min(profile.maxSpeed, profile.ridingLimit), [start, end]);
  }
  const { response, body } = await requestJson(`${serverUrl.replace(/\/$/, '')}/route`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ start, end, kind, language:getLanguage(),routePreferences:preferences, maxSpeed: profile.maxSpeed, ridingLimit: profile.ridingLimit }) });
  if (!response.ok) throw new Error(body.error || `Routing error ${response.status}`);
  if (body.route) return body.route as Route;
  if (!body.paths?.[0]) throw new Error('No route found.');
  return { ...fromGraphHopper(body.paths[0], kind), plannedCap: Math.min(profile.maxSpeed, profile.ridingLimit) };
}

export async function fetchRoute(start:Coord,end:Coord,kind:'bike'|'car',profile:Profile):Promise<Route>{const preferences=await AsyncStorage.getItem('navigation-v1');let prefer=false,prefs:RoutePreferences={};try{const n=JSON.parse(preferences||'{}');prefer=n.preferOfflineRouting===true;prefs=routePreferences(n);}catch{}if(prefer||typeof navigator!=='undefined'&&navigator.onLine===false){const local=await offlineRoute(start,end,kind,profile,prefs);if(local)return local;}try{return await onlineRoute(start,end,kind,profile,prefs);}catch(error){const local=await offlineRoute(start,end,kind,profile,prefs);if(local)return local;throw error;}}

async function onlineAddresses(query: string, signal?: AbortSignal): Promise<AddressResult[]> {
  if (query.trim().length < 3 || query.length > 200) throw new Error('Enter an address or place between 3 and 200 characters.');
  if (!serverUrl) { const data = await publicJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(query.trim())}&limit=5`, undefined, signal); return photonResults(data); }
  const { response, body } = await requestJson(`${serverUrl.replace(/\/$/, '')}/geocode?q=${encodeURIComponent(query.trim())}`, {signal}, 15000);
  if (!response.ok) throw new Error(body.error || 'Address search unavailable');
  return body.results.map((r: any) => ({...r, name:r.name || r.label.split(',')[0],address:r.address || r.label}));
}

export async function searchAddresses(query: string, signal?: AbortSignal): Promise<AddressResult[]> {
  try {
    return await onlineAddresses(query, signal);
  } catch (error) {
    return offlineSearch(query, error, signal, offlineAddresses);
  }
}

const publicJson = publicMapClient(Platform.OS !== 'web');

export async function fetchItinerary(start:Coord,end:Coord,stops:import('../core/itinerary').RouteStop[],kind:'bike'|'car',profile:Profile){if(!stops.length)return fetchRoute(start,end,kind,profile);const {joinLegs}=await import('../core/itinerary');const points=[start,...stops.map(s=>s.coordinate),end],legs:Route[]=[];for(let i=1;i<points.length;i++)legs.push(await fetchRoute(points[i-1],points[i],kind,profile));return joinLegs(legs,stops);}

export async function reverseAddress(coordinate:Coord):Promise<string|undefined>{const data=await publicJson(`https://photon.komoot.io/reverse?lon=${coordinate[0].toFixed(5)}&lat=${coordinate[1].toFixed(5)}&limit=1`);return photonResults(data)[0]?.label;}
export async function enrichElevation(route:Route):Promise<Route>{try{const count=Math.min(100,route.coordinates.length),indexes=Array.from({length:count},(_,i)=>Math.round(i*(route.coordinates.length-1)/(count-1))),shape=indexes.map(i=>({lon:route.coordinates[i][0],lat:route.coordinates[i][1]}));const data=await publicJson('https://valhalla1.openstreetmap.de/height',{shape});if(!Array.isArray(data.height)||data.height.length!==count||data.height.some((v:unknown)=>typeof v!=='number'||!Number.isFinite(v)))return route;const elevation=route.coordinates.map((_,i)=>{let n=1;while(n<indexes.length-1&&indexes[n]<i)n++;const f=(i-indexes[n-1])/Math.max(1,indexes[n]-indexes[n-1]);return data.height[n-1]+f*(data.height[n]-data.height[n-1]);});return {...route,elevation};}catch{return route;}}

/** Area naming uses free Photon reverse geocoding; omit street numbers for a region. */
export async function reverseAreaName(bounds:import('../core/mapArea').AreaBounds):Promise<string|undefined>{const lon=(bounds[0]+bounds[2])/2,lat=(bounds[1]+bounds[3])/2;const data=await publicJson(`https://photon.komoot.io/reverse?lon=${lon.toFixed(5)}&lat=${lat.toFixed(5)}&limit=1`);return mapAreaName(data,bounds);}

/** One provider request chooses consistent snapped junctions for every leg of a loop. */
export async function fetchExplorationItinerary(start:Coord,stops:import('../core/itinerary').RouteStop[],profile:Profile,current:()=>boolean=()=>true,end:Coord=start,kind:'bike'|'car'='bike'):Promise<Route>{
 const raw=await AsyncStorage.getItem('navigation-v1');let prefs=routePreferences(undefined);try{prefs=routePreferences(JSON.parse(raw||'{}'));}catch{}
 const q=valhallaRequest(start,end,kind,profile,getLanguage(),prefs);q.locations=[start,...stops.map(s=>s.coordinate),end].map(([lon,lat])=>({lon,lat}));
 const data=await publicJson('https://valhalla1.openstreetmap.de/route',q);
 if(!current())throw new Error('Selection cancelled');if(data?.trip?.legs?.length!==stops.length+1)throw new Error('Incomplete itinerary');
 const legs:Route[]=[];for(const leg of data.trip.legs){if(!current())throw new Error('Selection cancelled');legs.push(fromValhalla({trip:{legs:[leg]}},{verificationError:'Road verification unavailable'},kind,Math.min(profile.maxSpeed,profile.ridingLimit)));}
 const {joinLegs}=await import('../core/itinerary');return joinLegs(legs,stops);
}

/** One matrix for the chosen mode. Never send custom-server requests to a second provider. */
export async function optimizeStops(start:Coord,end:Coord,stops:Coord[],kind:'bike'|'car',profile:Profile,
  preferences:RoutePreferences,signal:AbortSignal) {
  const {fastestStopOrder, stopMatrixRequest}=await import('../core/stopOrder');
  const matrix=stopMatrixRequest(start,end,stops,kind,profile,preferences);
  if (signal.aborted || (typeof navigator!=='undefined' && navigator.onLine===false)) throw new Error('Offline');
  const response=serverUrl
    ? await publicJson(serverUrl.replace(/\/$/,'')+'/stop-matrix',
      {start,end,stops,kind,maxSpeed:profile.maxSpeed,ridingLimit:profile.ridingLimit,routePreferences:preferences},signal)
    : await publicJson('https://valhalla1.openstreetmap.de/sources_to_targets',matrix,signal);
  return fastestStopOrder(response,stops.length);
}

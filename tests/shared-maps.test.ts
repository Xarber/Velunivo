// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {expandMapLink,mapLinkResolver} from '../server/mapRedirect';
import {extractMapLink,mapLink,preferredMapLink} from '../server/shared/mapLinks';
import {redirectSystemPath} from '../src/app/+native-intent';
import {importedJourney,parseMapsRoute,resolveSharedAddress,routePoints} from '../src/core/sharedMaps';
import {forgetMapLink,lookupMapLink,receiveMapLink,pendingMapLink} from '../src/sharing/mapInbox';
import {mapsDirectionsUrl} from '../src/core/externalMaps';
import type {RouteStop} from '../src/core/itinerary';

const apple='https://maps.apple.com';
const google='https://www.google.com/maps';
const short='https://maps.app.goo.gl/abc123';
const link=apple+'/place?coordinate=41.87%2C12.48&name=Station%20A%20%26%20B';
test('iOS inbound URLs preserve encoded text without persisting an address in navigation history',()=>{
  const path=redirectSystemPath({initial:true,path:'velunivo://share/maps?map='+encodeURIComponent(link)});
  const receipt=new URL(path,'https://velunivo.xcenter.it').searchParams.get('receipt');
  assert.match(path,/^\/share\/maps\?receipt=/);
  assert.ok(!path.includes('Station'));
  assert.equal(lookupMapLink(receipt),link);
  forgetMapLink('stale');assert.equal(lookupMapLink(receipt),link);
  forgetMapLink(receipt);assert.equal(lookupMapLink(receipt),undefined);
  assert.equal(receiveMapLink('hi'),'/share/maps');
  const old=receiveMapLink(link,10).split('=')[1];assert.equal(lookupMapLink(old,300011),undefined);
  assert.equal(pendingMapLink(JSON.stringify({url:link,createdAt:100}),300100),link);
  for(const file of ['bad',JSON.stringify({url:link,createdAt:100}),JSON.stringify({url:'https://example.com',createdAt:300101})])
    assert.equal(pendingMapLink(file,300102),undefined);
  assert.equal(redirectSystemPath({initial:false,path:'velunivo:///share/route?from=x'}),'/share/route?from=x');
  assert.equal(redirectSystemPath({initial:false,path:'velunivo://share/trip?pin=x'}),'/share/trip?pin=x');
});
test('local place import keeps pin, label, order and current-location semantics',()=>{
  const route=parseMapsRoute(link);
  assert.deepEqual(route.destination,{coordinate:[12.48,41.87],label:'Station A & B'});
  const journey=importedJourney(route,routePoints(route) as RouteStop[],5);
  assert.equal(journey.startCurrent,true);assert.equal(journey.requestedAt,5);assert.deepEqual(journey.stops,[]);
  assert.deepEqual(parseMapsRoute(apple+'/?ll=1.2,-4&q=A').destination,{label:'A',coordinate:[-4,1.2]});
  assert.equal(parseMapsRoute(apple+'/place?address=Market+Square').destination.label,'Market Square');
  assert.equal(parseMapsRoute(apple+'/?q=Santa+Croce').destination.label,'Santa Croce');
  assert.deepEqual(parseMapsRoute(google+'?q=1,2+(Cafe)').destination,{coordinate:[2,1],label:'Cafe'});
  assert.equal(parseMapsRoute(google+'/search/?api=1&query=Main+Road').destination.label,'Main Road');
  assert.deepEqual(parseMapsRoute(google+'/place/Center/@1,2,16z/data=!4m2!3d3!4d4').destination,{label:'Center',coordinate:[4,3]});
  assert.equal(parseMapsRoute(google+'/place/A+Place/@1,2,5z').destination.label,'A Place');
});
test('Velunivo outgoing URLs round trip with the requested transport',()=>{
  for(const service of ['apple','google'] as const)for(const mode of ['car','bike'] as const){
    const route=parseMapsRoute(mapsDirectionsUrl(service,[-3,40],[5,46],mode));
    assert.deepEqual(route.source?.coordinate,[-3,40]);assert.deepEqual(route.destination.coordinate,[5,46]);
    assert.equal(route.preferredKind,mode);assert.equal(route.unsupportedMode,false);
  }
});
test('Apple and Google shared directions retain all intermediate stops',()=>{
  const a=parseMapsRoute(apple+'/directions?source=1,2&waypoint=3,4&waypoint=5,6&destination=7,8&mode=cycling');
  const b=parseMapsRoute(google+'/dir/?api=1&origin=1,2&waypoints=3,4%7C5,6&destination=7,8&travelmode=bicycling');
  assert.deepEqual(a,b);
  const journey=importedJourney(a,routePoints(a) as RouteStop[]);
  assert.deepEqual(journey.stops?.map(p=>p.coordinate),[[4,3],[6,5]]);
  assert.deepEqual(journey.start,[2,1]);assert.deepEqual(journey.end,[8,7]);
  assert.equal(journey.startCurrent,false);
  assert.deepEqual(parseMapsRoute('https://maps.google.it/?saddr=Here&daddr=School+to:Home&dirflg=d').stops,[{label:'School'}]);
  assert.equal(parseMapsRoute(apple+'/directions?destination=A&mode=walking').unsupportedMode,true);
  assert.equal(parseMapsRoute(google+'/dir//Colosseum/@1,2/data=!1d12.49!2d41.89!3e0').source,undefined);
  const named=parseMapsRoute(google+'/dir/Colosseum/1,2/Piazza+Est/@1,2/data=!1d12.49!2d41.89!1d12.6!2d42!3e1');
  assert.deepEqual(named.destination,{label:'Piazza Est',coordinate:[12.6,42]});
  assert.equal(named.preferredKind,'bike');assert.equal(named.stops[0].label,'1,2');
  assert.equal(parseMapsRoute(google+'/dir/Point+A/Point+B/@1,2,15z').source?.label,'Point A');
});
test('invalid, oversized or incomplete shares never become routes through a wrong point',()=>{
  for(const value of [short,apple,apple+'/?q=91,190',google+'/@12,23,10z',google+'/dir/','file:///maps',google+'/dir/a//b',
    google+'/dir/?destination=a&waypoints='+Array(13).fill('b').join('|'),apple+'/?q=place_id:1234'])
    assert.throws(()=>parseMapsRoute(value),value);
  assert.throws(()=>importedJourney(parseMapsRoute(link),[]));
  assert.throws(()=>importedJourney(parseMapsRoute(link),[{label:'x',coordinate:[200,84]}]));
  assert.equal(extractMapLink('Meet here (https://maps.app.goo.gl/abc123).'),short);
  assert.equal(extractMapLink('Location\n'+link),link);
  assert.equal(extractMapLink('x'.repeat(17000)),undefined);
  for(const value of ['https://maps.google.com.foo/','https://foo.google.com/maps','http://maps.apple.com/',
    'https://maps.apple.com:444/','https://user@maps.apple.com','https://goo.gl/test','https://google.com/',
    'https://maps.apple/unrelated','https://maps.app.goo.gl/a/b','garbage','a'.repeat(9000)])assert.equal(mapLink(value),undefined,value);
});
test('short link broker reads only manual redirects on the original provider',async()=>{
  const long=google+'/place/Station';
  const visited:string[]=[];
  const redirect=(url:string)=>new Response(null,{status:302,headers:{location:url}});
  assert.equal(await expandMapLink(short,async(url,init)=>{
    visited.push(url);assert.equal(init.redirect,'manual');assert.equal(init.credentials,'omit');
    return redirect(visited.length===1?'https://goo.gl/maps/xyz':long);
  }),long);
  assert.deepEqual(visited,[short,'https://goo.gl/maps/xyz']);
  assert.equal(await expandMapLink('https://maps.apple/p/AB-123',async()=>redirect(link)),link);
  for(const unsafe of ['http://127.0.0.1',link,short,'https://example.org','https://maps.app.goo.gl:444/bad']){
    let calls=0;
    assert.equal(await expandMapLink(short,async()=>{calls++;return redirect(unsafe);}),undefined);
    assert.equal(calls,1);
  }
  assert.equal(await expandMapLink(long),undefined);
  assert.equal(await expandMapLink(short,async()=>new Response('no redirect')),undefined);
  let count=0;assert.equal(await expandMapLink(short,async()=>redirect('/next'+count++)),undefined);assert.equal(count,4);
  const resolve=mapLinkResolver(async()=>redirect(long));
  assert.equal((await resolve('')).status,400);
  assert.equal((await resolve(long)).status,400);
  assert.deepEqual(await resolve(short),{status:200,expanded:long});
  assert.equal((await mapLinkResolver(async()=>redirect('https://invalid.com'))(short)).status,422);
  assert.equal((await mapLinkResolver(async()=>{throw Error();})(short)).status,502);
  const burst=await Promise.all(Array.from({length:9},()=>resolve(short)));
  assert.equal(burst.at(-1)?.status,429);
});

test('the client sends only a short URL and refuses mismatched responses',async t=>{
  const {resolveMapRoute}=await import('../src/services/mapImport');
  const controller=new AbortController();
  const full=google+'/place/Colosseum/@1,2/data=!3d41.8902!4d12.4922';
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  let calls=0;
  let reply=full;
  globalThis.fetch=async (url,init)=>{
    assert.match(String(url),/\/api\/maps\/resolve$/);
    assert.equal(init?.credentials,'omit');assert.equal(init?.method,'POST');
    assert.deepEqual(JSON.parse(String(init?.body)),{url:short});
    calls++;
    return Response.json({url:reply});
  };
  assert.deepEqual((await resolveMapRoute(link,controller.signal)).destination.coordinate,[12.48,41.87]);
  await assert.rejects(resolveMapRoute('data:text/plain,bad',controller.signal));
  assert.equal(calls,0);
  assert.deepEqual((await resolveMapRoute(short,controller.signal)).destination.coordinate,[12.4922,41.8902]);
  assert.equal(calls,1);
  for(const candidate of [link,short,'https://example.net']){reply=candidate;await assert.rejects(resolveMapRoute(short,controller.signal));}
  globalThis.fetch=async()=>{throw Error('offline');};
  await assert.rejects(resolveMapRoute(short,controller.signal),/Could not expand/);
});

test('take a full Apple itinerary over a preview pin, a short URL and an endpoint-only alternative',()=>{
  const ends=apple+'/directions?source=1,2&destination=3,4';
  const full=ends+'&waypoint=5,6&waypoint=7,8&waypoint-place-id=I222';
  assert.equal(preferredMapLink([short,link,ends,full]),full);
  assert.equal(preferredMapLink([full,ends,link,short]),full);
  assert.equal(extractMapLink([link,ends,full].join('\n')),full);
  assert.equal(extractMapLink([link,short].join(' ')),short);
  assert.equal(extractMapLink('https://example.com/directions?destination=A '+link),link);
  const receipt=receiveMapLink([link,full].join('\n')).split('=')[1];
  assert.equal(lookupMapLink(receipt),full);
  forgetMapLink(receipt);
});
test('GPS origin is not geocoded, counted as a stop or replaced by an old planner input',()=>{
  for(const initial of ['','source=My+Location&','source=My+current+location&','source=Posizione%20corrente&',
    'source=La+mia+posizione&','source=Ort&source-place-id=my-location&','source=my-location&',
    'waypoint=My%20location&','source=Aktueller+Standort&','source=Minha+localiza%C3%A7%C3%A3o&']){
    const url=apple+'/directions?'+initial+'destination=41.87,12.41&waypoint=41.88,12.4&waypoint-place-id=I123&destination-place-id=I456&mode=cycling';
    const route=parseMapsRoute(url);
    assert.equal(route.source,undefined,initial);
    assert.deepEqual(routePoints(route).map(p=>p.coordinate),[[12.4,41.88],[12.41,41.87]]);
    const j=importedJourney(route,routePoints(route) as RouteStop[]);
    assert.equal(j.startCurrent,true);
    assert.deepEqual(j.stops?.map(p=>p.coordinate),[[12.4,41.88]]);
    assert.deepEqual(j.end,[12.41,41.87]);
    assert.equal(j.preferredKind,'bike');
  }
  assert.throws(()=>parseMapsRoute(apple+'/directions?source=1,2&waypoint=My+Location&destination=3,4'));
  assert.throws(()=>parseMapsRoute(apple+'/directions?destination=My+Location'));
  assert.throws(()=>parseMapsRoute(apple+'/directions?destination=&q=Preview'));
  assert.deepEqual(parseMapsRoute(apple+'/directions?destination=1,2&destination=3,4').stops[0].coordinate,[2,1]);
  assert.deepEqual(parseMapsRoute(apple+'/?saddr=Current+Location&daddr=1,2+to:3,4').destination.coordinate,[4,3]);
});
test('external directions preserve intermediate stops, in travel order, in both providers',()=>{
  for(const provider of ['apple','google'] as const){
    const link=mapsDirectionsUrl(provider,[2,1],[10,9],'car',[[4,3],[6,5],[8,7]]);
    const params=new URL(link).searchParams;
    if(provider==='apple')assert.deepEqual(params.getAll('waypoint'),['3,4','5,6','7,8']);
    else assert.equal(params.get('waypoints'),'3,4|5,6|7,8');
    assert.deepEqual(routePoints(parseMapsRoute(link)).map(p=>p.coordinate),[[2,1],[4,3],[6,5],[8,7],[10,9]]);
    assert.throws(()=>mapsDirectionsUrl(provider,[2,1],[10,9],'bike',[[Infinity,0]]));
  }
});
test('a shared address uses an exact match or ranked result without confirmation and lets an empty search recover',async()=>{
  const saved={name:'Station',address:'Station Place',id:'a',coordinate:[2,1] as [number,number]};
  const exact={...saved,label:'Station, Near Park'};
  const other={...exact,label:'Ranked result',name:'Other',address:'Second'};
  const never=async()=>{throw new Error('No external lookup expected');};
  assert.deepEqual(await resolveSharedAddress(' STATION ',[saved],never),{coordinate:[2,1],label:'Station'});
  assert.equal((await resolveSharedAddress('station place',[],async()=>[other,exact]))?.label,exact.label);
  assert.equal((await resolveSharedAddress('unknown',[],async()=>[other,exact]))?.label,other.label);
  assert.equal(await resolveSharedAddress('unknown',[],async()=>[]),undefined);
  assert.equal(await resolveSharedAddress('unknown',[],async()=>[{...other,coordinate:[0,200]}]),undefined);
  await assert.rejects(resolveSharedAddress('My location',[],never),/Share an Apple Maps/);
});

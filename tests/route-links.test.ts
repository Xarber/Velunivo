// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {redirectSystemPath} from '../src/app/+native-intent';
import {trackPath} from '../src/sharing/routeTrack';
import {routeLink,appRouteLink,readRouteLink} from '../src/sharing/routeLinks';
import {receiveTrack,lookupTrack,forgetTrack} from '../src/sharing/trackInbox';
import {groupRoute} from '../src/groups/model';
import type {Route} from '../src/core/types';

const route:Route = {
  id:'private-id',name:'personal notes',source:'valhalla',kind:'bike',
  coordinates:[[12.123456789,42],[12.25,41.95858332343],[12.33,41.978],[12.123456789,42]],
  startLabel:'Casa',endLabel:'Città',returnStartIndex:2,waypoints:[{label:'Café',coordinate:[12.25,41.95858332343]}],
  steps:[{text:'Svolta a destra → via Po',distance:15.66,sign:2,index:1},{text:'桜',sign:0,index:2,distance:76}],
  safetyWarnings:['Road access unknown'],warnings:['private diagnostic'],details:{battery:[[1,2,70]]},
  savedAt:1000,plannedCap:22, elevation:[1,2,3,4],
};
function opened(s:string) {
  const u=new URL(s);
  return readRouteLink(Object.fromEntries(u.searchParams),u.hash.slice(1));
}

test('the same original loop and maneuvers open on web, through native handoff and in a riding group',()=>{
  const link=routeLink(route);
  const u=new URL(link);
  assert.equal(u.search,'?v=1');
  assert.equal(u.pathname,'/share/route');
  assert.ok(!link.includes(route.id)&&!link.includes('Casa'));
  const entry=opened(link)!;
  const r=entry.sharedTrack!;
  assert.equal(r.source,'gpx');
  assert.equal(r.kind,'track');
  assert.notEqual(r.id,route.id);
  assert.notEqual(r.name,route.name);
  assert.deepEqual(r.details,{});
  assert.equal(r.savedAt,undefined);
  assert.equal(r.plannedCap,undefined);
  assert.equal(r.elevation,undefined);
  assert.equal(entry.startLabel,route.startLabel);
  assert.equal(entry.endLabel,route.endLabel);
  for(const copy of [r,groupRoute(route)!,groupRoute(r)!]) {
    assert.deepEqual(copy.coordinates,route.coordinates);
    assert.deepEqual(copy.steps,route.steps);
    assert.deepEqual(copy.waypoints,route.waypoints);
    assert.deepEqual(copy.safetyWarnings,route.safetyWarnings);
    assert.equal(copy.returnStartIndex,route.returnStartIndex);
  }
  assert.equal(entry.requestedAt,0);
  for(const url of [link,appRouteLink(entry,u.hash.slice(1))]){
    const target=redirectSystemPath({initial:true,path:url});
    assert.match(target,/^\/share\/route\?v=1&receipt=/);
    assert.ok(!target.includes(u.hash));
    const query=new URL(target,u).searchParams;
    const token=query.get('receipt')!;
    const restored=readRouteLink(Object.fromEntries(query),lookupTrack(token));
    assert.deepEqual(restored,entry);
    forgetTrack(token);
    assert.equal(lookupTrack(token),undefined);
  }
});

test('missing, corrupt or unreasonably large links cannot fall back to a different route',()=>{
  const url=new URL(routeLink(route)),frag=url.hash.slice(1);
  const params={start:'9,45',end:'10,45',v:'1'};
  for(const missing of [undefined,[],null,'',frag.slice(0,-5),frag.replace(/^\d+\./,'1500001.'),
    frag.replace(/^\d+\./,'60.'),frag+'yy','M'.repeat(350031),'27.'+'a'.repeat(20)+'.A']){
    assert.equal(readRouteLink(params,missing),null);
  }
  assert.equal(readRouteLink({...params,v:'7'},frag),null);
  assert.equal(receiveTrack(new URL('velunivo://share/route?v=1')),'/share/route?v=1');
  const a=receiveTrack(url,1).split('receipt=')[1];
  const b=receiveTrack(url,2).split('receipt=')[1];
  assert.equal(lookupTrack(a,3),undefined);
  assert.equal(lookupTrack(b,4),frag);
  assert.equal(lookupTrack(b,300_003),undefined);
  assert.throws(()=>routeLink({...route,coordinates:[]}));
});

test('legacy links remain endpoint-only and validate all stops',()=>{
  const legacy={start:'9,45',end:'10,45',stops:JSON.stringify(route.waypoints)};
  const entry=readRouteLink(legacy)!;
  assert.equal(entry.sharedTrack,undefined);
  assert.equal(entry.startLabel,'Ride start');
  assert.equal(entry.endLabel,'Destination');
  assert.deepEqual(entry.stops,route.waypoints);
  assert.deepEqual(opened(appRouteLink(entry,undefined)),entry);
  assert.equal(readRouteLink({...legacy,start:',0'}),null);
  for(const stops of [{},'[null]','{bad','[]'.repeat(3_000)])
    assert.equal(readRouteLink({...legacy,stops}),null);
});

test('remote tracks reject invalid points, maneuvers, unsafe shape and return split',()=>{
  for (const bad of [null,1,{coordinates:[[0,0],[180,86]]},{coordinates:Array(20_001).fill([0,0])},
    {steps:[null]}, {steps:[{...route.steps[0],index:5}]}, {steps:[{...route.steps[0],distance:Infinity}]},
    {waypoints:{}}, {returnStartIndex:-1}, {returnStartIndex:4}, {safetyWarnings:[{}]}]){
    assert.equal(trackPath(typeof bad==='object'&&bad?{...route,...bad}:bad),null);
  }
});

test('a long imported GPX can be shared without rounding points or recording speed data',()=>{
  const coordinates:Route['coordinates']=Array.from({length:5800},(_,i)=>[9.11+i*.00001,45.46+Math.sin(i*.01)*.005]);
  const link=routeLink({...route,coordinates});
  assert.deepEqual(opened(link)?.sharedTrack?.coordinates,coordinates);
});

// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {distance} from '../src/core/geo';
import {routeLayers} from '../src/core/routeLayers';
import {replayPath,replayObservations} from '../src/core/replayPath';
import {replayFrames} from '../src/core/rideReplay';
import {type Observation,NavigationGuide,plausibleGuide,ReplayStreets} from '../src/core/replayStreets';
import type {Coord,Fix,Route} from '../src/core/types';
import type {RecordedRide,RideSample} from '../src/core/recordings';

const xy=(x:number,y=0):Coord=>[x/111320,y/111320];
const fix=(x:number,y:number,timestamp:number):Fix=>({coordinate:xy(x,y),accuracy:5,speed:5,timestamp});
const point=(x:number,y:number,at:number):Observation=>({coordinate:xy(x,y),accuracy:6,at});
const approx=(a:Coord|undefined,b:Coord)=>assert.ok(a && distance(a,b)<.01,JSON.stringify({a,b}));
const ride:RecordedRide={id:'fixture',name:'test',vehicle:{id:'s',name:'Scooter',kind:'escooter',maxSpeed:25,ridingLimit:20},
  startedAt:100_000,startLabel:'A',endLabel:'B',status:'finished',samples:4,chunks:1,meters:20,preview:[]};
function sample(x:number,t:number):RideSample{
 const pos=fix(x,0,ride.startedAt+t);
 return {fix:pos,pathFix:pos,compass:null,accelerometer:null,gyroscope:null};
}

test('replay retains the street corner seen during navigation and scrubs around it in both directions',()=>{
 const route=[xy(0),xy(10),xy(10,5),xy(10,25)],guide=new NavigationGuide();
 assert.equal(guide.accept(fix(0,1,1000),route,{index:0,coordinate:xy(0)},false),undefined);
 const leg=guide.accept(fix(11,5,3000),route,{index:1,coordinate:xy(10,5)},false);
 assert.deepEqual(leg,[xy(0),xy(10),xy(10,5)]);
 const points=[point(0,1,0),{...point(11,5,2000),guide:leg}];
 const initial=JSON.stringify(points),path=replayPath(points);
 assert.equal(path.guided,1);
 assert.deepEqual(path.segments,[leg]);
 approx(path.positionAt(1800),xy(10,3.5));
 approx(path.positionAt(400),xy(3));
 approx(path.positionAt(2000),xy(10,5));
 assert.equal(path.positionAt(-1),undefined);
 assert.equal(initial,JSON.stringify(points));
 assert.equal(guide.accept(fix(10,9,4000),route,{index:2,coordinate:xy(10,9)},true),undefined);
 assert.equal(guide.accept(fix(10,14,5000),[...route],{index:2,coordinate:xy(10,14)},false),undefined);
});

test('saved and downloaded streets work in either direction without extra location requests',()=>{
 const points=[point(0,1,0),point(10,2,2000),point(20,-1,4000)];
 const library=new ReplayStreets(points);
 library.add([xy(35),xy(8),xy(-2)]);
 const path=replayPath(points,library);
 assert.equal(path.local,2);
 approx(path.positionAt(1000),xy(5));
 approx(path.positionAt(2100),xy(10.5));
 const offline=new ReplayStreets(points);
 offline.addPack({schema:1,id:'local',name:'area',downloadedAt:1000,bounds:[-1,-1,1,1],
   elements:[{type:'node',id:1,lon:-.001,lat:0},{type:'node',id:2,lon:.001,lat:0},
     {type:'way',id:3,tags:{highway:'cycleway'},nodes:[1,2]},
     {type:'way',id:4,tags:{highway:'proposed'},nodes:[1,2]}]});
 const matched=replayPath(points,offline);
 assert.equal(matched.local,2);
 approx(matched.positionAt(3000),xy(15));
});

test('parallel streets, deviations, ambiguous GPS and missing nodes keep the recorded line',()=>{
 const points=[point(0,0,0),point(10,0,2000)];
 for(const roads of [[[xy(-2,3),xy(12,3)],[xy(-2,-3),xy(12,-3)]],
   [[xy(-2,25),xy(12,25)]],[[xy(-2,3),xy(-2,3)]],[[xy(-2),xy(20_000)]]]){
   const streets=new ReplayStreets(points);
   roads.forEach(road=>streets.add(road));
   assert.equal(replayPath(points,streets).local,0);
 }
 const roads=new ReplayStreets(points);
 roads.addPack({schema:1,id:'local',name:'area',downloadedAt:1,bounds:[-1,-1,1,1],
   elements:[{type:'node',id:1,lon:-.001,lat:0},{type:'node',id:2,lon:.001,lat:0},
     {type:'way',id:3,tags:{highway:'residential'},nodes:[1,99,2]}]});
 assert.equal(replayPath(points,roads).local,0);
 roads.add([xy(-5,1),xy(20,1)]);
 assert.equal(replayPath([{...points[0],accuracy:34},points[1]],roads).local,0);
 for(const invalid of [undefined,[[Infinity,0],xy(10)],[xy(0),xy(10,12),xy(10)],Array(26).fill(xy(0)),
   [xy(10),xy(0)],[xy(0),xy(40,1),xy(10)],[xy(1),xy(4)]]){
   assert.equal(plausibleGuide(points[0],points[1],invalid),false);
 }
});

test('stale, teleporting and explicitly interrupted samples never draw a chord through the gap',()=>{
 const points=[point(0,0,0),point(10,0,2000),{...point(20,0,4000),breakBefore:true},
   point(30,0,6000),point(50,0,21000),point(60,0,23000),point(180,0,24000)];
 const path=replayPath(points);
 const route:Route={id:'replay-test',name:'A',kind:'track',source:'gpx',
   coordinates:path.segments.flat(),steps:[],details:{},warnings:[]};
 const rendered=routeLayers([route],route,undefined,{replay:path.segments},'#abc');
 assert.deepEqual(rendered.map(s=>s.coordinates),[[xy(0),xy(10)],[xy(20),xy(30)],[xy(50),xy(60)]]);
 assert.ok(rendered.every(s=>s.color==='#abc'));
 approx(path.positionAt(3000),xy(10));
 approx(path.positionAt(14000),xy(30));
 approx(path.positionAt(23500),xy(60));
 assert.equal(replayPath([]).positionAt(0),undefined);
});

test('a stopped marker holds its position, jitter is reduced and raw measurements remain untouched',()=>{
 const observations=[point(0,0,0),point(10,2,2000),point(20,0,4000)];
 approx(replayPath(observations).positionAt(2000),xy(10));
 approx(observations[1].coordinate,xy(10,2));
 const samples=[sample(0,0),{...sample(0,8000),pathFix:null},sample(10,10000),
   {...sample(20,12000),breakBefore:true}];
 const initial=JSON.stringify(samples);
 const frames=replayFrames(ride,samples),path=replayPath(replayObservations(frames));
 approx(path.positionAt(7500),xy(0));
 approx(path.positionAt(9000),xy(5));
 assert.equal(path.segments.length,2);
 assert.equal(JSON.stringify(samples),initial);
 const legacy=replayObservations(replayFrames(ride,samples.map(({pathFix,...s})=>s)));
 assert.equal(legacy.at(-1)?.breakBefore,true);
});

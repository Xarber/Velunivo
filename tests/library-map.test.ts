// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {previewCamera,previewShape} from '../src/core/previewGeometry';
import {previewWindow,visibleCards} from '../src/core/previewWindow';
import type {Coord,Route} from '../src/core/types';

const route = (coordinates: Coord[], turn?: number): Route => ({
  id:'test',name:'Trip',kind:'track',source:'gpx',coordinates,steps:[],details:{},warnings:[],returnStartIndex:turn,
});

test('native lists only notify when intersecting rows change and ignore section headers',()=>{
  const window=previewWindow();
  let changes=0;
  const cancel=window.subscribe(()=>changes++);
  const report=(...visible:(number|null)[])=>window.onViewableItemsChanged({viewableItems:visible.map(index=>({index}))});
  assert.equal(window.active(0),false);
  report(null,0,1,-1);
  assert.equal(window.active(0),true);
  assert.equal(window.active(-1),false);
  report(1,0);
  assert.equal(changes,1);
  report(4,5);
  assert.equal(window.active(0),false);
  assert.equal(window.active(5),true);
  assert.equal(changes,2);
  report();
  cancel();
  report(1);
  assert.equal(changes,3);
});

test('horizontal rails can expose part of the next card or all three on tablets',()=>{
  assert.equal(visibleCards(0,302,350,12),3);
  assert.equal(visibleCards(314,302,350,12),6);
  assert.equal(visibleCards(628,302,350,12),4);
  assert.equal(visibleCards(-60,302,350,12),1);
  assert.equal(visibleCards(0,300,1070,12),7);
});

test('full path, coordinates and return split survive thumbnail simplification and display resizing',()=>{
  const path: Coord[]=Array.from({length:30000},(_,i)=>[9+i*.00001,45+Math.sin(i/1200)/60]);
  const input=route(path,12811);
  input.waypoints=[{label:'Stop',coordinate:[9.06,45]}];
  const shape=previewShape({route:input})!;
  assert.ok(shape.outbound.length<=1024 && shape.returning.length<=1024);
  assert.deepEqual(shape.outbound[0],path[0]);
  assert.deepEqual(shape.outbound.at(-1),path[12811]);
  assert.deepEqual(shape.returning[0],path[12811]);
  assert.deepEqual(shape.returning.at(-1),path.at(-1));
  assert.deepEqual(shape.stops,[[9.06,45]]);
  for(const [w,h] of [[152,124],[312,148],[640,164]]){
    const camera=previewCamera(shape,w,h)!;
    for(const point of path){
      const [x,y]=camera.point(point);
      assert.ok(x>=17.99 && y>=17.99 && x<w-17.99 && y<h-17.99);
    }
  }
  assert.equal(input.coordinates.length,30000);
  assert.equal(input.returnStartIndex,12811);
});

test('renders compact paths across the date line, with no route implied for places or map downloads',()=>{
  const shape=previewShape({route:route([[179.8,45],[-179.7,45.25],[-179.5,45.12]])})!;
  assert.ok(shape.bounds[2]-shape.bounds[0]<1);
  assert.ok(shape.outbound[1][0]>180);
  assert.equal(shape.returning.length,0);
  const a=previewCamera(shape,320,125)!;
  assert.ok(a.zoom>6);
  const site=previewShape({place:[12,42]})!;
  assert.deepEqual(site.outbound,[]);
  const c=previewCamera(site,300,140)!;
  assert.equal(c.zoom,14);
  assert.deepEqual(c.point(site.place!),[150,70]);
  assert.deepEqual(previewShape({bounds:[179,20,-179,40]})?.bounds,[179,20,181,40]);
  assert.deepEqual(previewShape({bounds:[12,42,12.1,42.01]})?.bounds,[12,42,12.1,42.01]);
});

test('reject invalid locations and empty sizes, and center a very short track without zooming endlessly',()=>{
  assert.equal(previewShape({}),undefined);
  assert.equal(previewShape({place:[12,Infinity]}),undefined);
  assert.equal(previewShape({bounds:[1,42,2,41]}),undefined);
  assert.equal(previewShape({route:route([[0,89],[1,1]])}),undefined);
  assert.equal(previewShape({route:route([[12,42],[NaN,40],[12,44]])}),undefined);
  const point=previewShape({route:route([[0,0],[0,0]],8)})!;
  assert.equal(previewCamera(point,0,130),undefined);
  assert.equal(previewCamera(point,320,NaN),undefined);
  assert.equal(previewCamera(point,300,159)?.zoom,16);
  const dense=previewShape({route:route([[0,0],[0,.0001],[0.001,0],[0.19,0]])})!;
  assert.equal(dense.outbound.length,3);
});

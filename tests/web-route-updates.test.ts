// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import type {Map as WebMap} from 'maplibre-gl';
import {routeStroke} from '../src/core/routeLayers';
import {updateWebRoutes} from '../src/services/webRoutes';
import type {Coord} from '../src/core/types';

test('route updates touch only changed lines and keep traffic and transit below them',()=>{
  let dataChanges=0,paintChanges=0,moves=0;
  let order=['traffic','velunivo-transit'];
  const sources=new Map<string,unknown>(), layers=new Map<string,Record<string,unknown>>();
  const map={
    getLayersOrder:()=>order,
    getLayer:(id:string)=>layers.get(id), getSource:(id:string)=>sources.get(id),
    addSource(id:string){sources.set(id,{setData(){dataChanges++;}});},
    removeSource(id:string){assert.ok(!layers.has(id));sources.delete(id);},
    addLayer({id,paint}:{id:string;paint:Record<string,unknown>}){layers.set(id,paint);order.push(id);},
    removeLayer(id:string){layers.delete(id);order=order.filter(x=>x!==id);},
    moveLayer(id:string){moves++;order=order.filter(x=>x!==id).concat(id);},
    getPaintProperty(id:string,key:string){return layers.get(id)![key];},
    setPaintProperty(id:string,key:string,value:string){paintChanges++;layers.get(id)![key]=value;},
  } as unknown as WebMap;
  const a={id:'a',coordinates:[[1,2],[2,3]] as Coord[],color:'red',outline:'black'};
  const b={...a,id:'b',color:'blue'};
  const flat=routeStroke(false,false,'maplibre'), tilted=routeStroke(true,true,'maplibre');
  updateWebRoutes(map,[],flat);
  updateWebRoutes(map,[a,b],flat);
  updateWebRoutes(map,[a,b],flat);
  assert.deepEqual(order,['traffic','velunivo-transit','ride-a-outline','ride-a','ride-b-outline','ride-b']);
  assert.deepEqual([dataChanges,paintChanges,moves],[0,0,0]);
  updateWebRoutes(map,[a,{...b,coordinates:[[2,1],[9,9]]}],flat);
  assert.deepEqual([dataChanges,paintChanges,moves],[1,0,0]);
  updateWebRoutes(map,[b,{...a,color:'green'}],tilted);
  assert.deepEqual([dataChanges,paintChanges,moves],[2,5,4]);
  assert.equal(order.at(-1),'ride-a');
  updateWebRoutes(map,[b],flat);
  assert.equal(sources.size,1);
  updateWebRoutes(map,[],flat);
  assert.equal(sources.size,0);
  assert.deepEqual(order,['traffic','velunivo-transit']);
});

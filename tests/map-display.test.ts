// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Map as WebMap} from 'maplibre-gl';
import {appleMapType,imagery,imageryInsertion,mapViewMode,routeViewport} from '../src/core/mapDisplay';
import {replayMapPadding} from '../src/core/replayLayout';
import {routeStroke} from '../src/core/routeLayers';
import {defaultProfile} from '../src/core/types';
import {restorePreferences} from '../src/core/preferences';
import {setWebImagery,terrainSource} from '../src/services/webImagery';

test('the first map frame reserves the tablet replay column even before the map has loaded',()=>{
  const safe={top:24,bottom:0,left:0,right:0};
  const inset=replayMapPadding(1280,718,safe,540);
  const shot=routeViewport([[9.19,45.46],[9.18,45.47],[9.17,45.465]],inset);
  assert.deepEqual(shot?.bounds,[9.17,45.46,9.19,45.47]);
  assert.equal(shot?.padding.left,380);
  assert.equal(shot?.padding.right,100);
  assert.deepEqual(routeViewport([[9,45],[8,44]])?.padding,{top:40,bottom:40,left:40,right:40});
  assert.equal(routeViewport([]),undefined);
  assert.equal(routeViewport(undefined,inset),undefined);
});

test('satellite and tilt are independent, persistent choices with conservative defaults',()=>{
  const legacy=restorePreferences(null,defaultProfile);
  assert.equal(legacy.satellite,false);
  assert.equal(restorePreferences('{"satellite":"false"}',defaultProfile).satellite,false);
  for(const satellite of [true,false])for(const tilted of [true,false]){
    const prefs=restorePreferences(JSON.stringify({satellite,tilted}),defaultProfile);
    assert.deepEqual([prefs.tilted,prefs.satellite],[tilted,satellite]);
    assert.equal(appleMapType(satellite,tilted),satellite?(tilted?'hybridFlyover':'hybrid'):'mutedStandard');
    assert.equal(appleMapType(satellite,tilted,true),satellite?(tilted?'hybridFlyover':'hybrid'):'standard');
  }
});
test('dedicated maps support tilt without duplicating toolbar actions or skewing area selection',()=>{
  assert.deepEqual(mapViewMode({},true),{compact:true,tilted:true,allowTilt:true});
  assert.deepEqual(mapViewMode({areaSelection:{}},true),{compact:true,tilted:false,allowTilt:false});
  assert.deepEqual(mapViewMode({tools:'toolbar',tilted:false},true),{compact:false,tilted:false,allowTilt:true});
  assert.deepEqual(mapViewMode({tools:'preview'},true),{compact:false,tilted:false,allowTilt:false});
});
test('custom styles keep Velunivo overlays above imagery even with no building layer',()=>{
  assert.equal(imageryInsertion([]),undefined);
  assert.equal(imageryInsertion([{id:'buildings',type:'fill-extrusion'},{id:'ride-r1'}]),'buildings');
  for(const id of ['ride-1-outline','velunivo-transit','scratch-fill','waterway_line_label','planning','traffic'])
    assert.equal(imageryInsertion([{id:'background'},{id}]),id);
  assert.match(imagery.tiles[0],/\/g\/\{z\}\/\{y\}\/\{x\}\.jpg$/);
  assert.match(imagery.attribution,/2016/);
});
test('web hybrid terrain can switch repeatedly while preserving base, route, markers and scratch',()=>{
  const base=['background','road','building-3d','labels','scratch-fill','ride-selected'];
  const sources=new Map<string,unknown>(), layers=base.slice();
  let terrain:null|{source:string}=null;
  let opacity:unknown=['interpolate','zoom',12,0,15,1];
  const initialOpacity=opacity;
  const map={
    getPaintProperty:()=>opacity,
    setPaintProperty:(id:string,name:string,value:unknown)=>{
      assert.equal(id,'building-3d');
      assert.equal(name,'fill-extrusion-opacity');
      opacity=value;
    },
    getStyle:()=>({layers:layers.map(id=>({id,type:id==='building-3d'?'fill-extrusion':'line'}))}),
    getLayer:(id:string)=>layers.includes(id)?{type:id==='building-3d'?'fill-extrusion':'line'}:undefined,
    getSource:(id:string)=>sources.get(id),
    addSource:(id:string,value:unknown)=>{assert.ok(!sources.has(id));sources.set(id,value);},
    removeSource:(id:string)=>{assert.notEqual(terrain?.source,id);assert.ok(sources.delete(id));},
    addLayer:(row:{id:string;source:string},before?:string)=>{
      assert.ok(sources.has(row.source));assert.ok(!layers.includes(row.id));
      layers.splice(before?layers.indexOf(before):layers.length,0,row.id);
    },
    removeLayer:(id:string)=>{assert.ok(layers.includes(id));layers.splice(layers.indexOf(id),1);},
    setTerrain:(value:typeof terrain)=>{terrain=value;},
    getTerrain:()=>terrain,
  };
  const display=(satellite:boolean,tilted:boolean)=>setWebImagery(map as unknown as WebMap,satellite,tilted);
  display(false,true);assert.equal(sources.size,0);
  display(true,false);assert.equal(sources.size,1);
  assert.equal(layers.indexOf(imagery.layer),2);
  assert.equal(opacity,0);
  display(true,true);display(true,true);
  assert.equal(opacity,0.36);
  assert.equal(sources.size,2);assert.ok(sources.has(terrainSource));
  assert.deepEqual(map.getTerrain(),{source:terrainSource,exaggeration:1});
  display(true,false);assert.equal(map.getTerrain(),null);assert.equal(sources.size,1);
  display(true,true);display(false,true);display(false,false);
  assert.equal(opacity,initialOpacity);
  assert.deepEqual(layers,base);assert.equal(sources.size,0);
});

test('only tilted imagery narrows the line and casing and doing so is reversible',()=>{
  for(const renderer of ['mapkit','maplibre'] as const){
    const road=routeStroke(false,false,renderer);
    const aerial=routeStroke(true,true,renderer);
    assert.ok(aerial.line>=3&&aerial.line<road.line);
    assert.ok(aerial.outline>aerial.line&&aerial.outline<road.outline);
    assert.equal(routeStroke(true,false,renderer),road);
    assert.equal(routeStroke(false,true,renderer),road);
    assert.equal(routeStroke(true,true,renderer),aerial);
  }
  assert.ok(routeStroke(true,true,'mapkit').line<routeStroke(true,true,'maplibre').line);
});

test('hybrid street references stay below labels without new network sources or leftover layers',async()=>{
 const {aerialStreets}=await import('../src/services/webImagery');
 const sources=new Set<string>(['openmaptiles']);
 const initial=['road_minor','waterway_line_label','ride-guidance'];
 const layers=[...initial];
 const map={
   getLayer:(id:string)=>layers.includes(id)?{id}:undefined,
   getStyle:()=>({layers:layers.map(id=>({id}))}),
   getSource:(id:string)=>sources.has(id),
   addSource:(id:string)=>sources.add(id),removeSource:(id:string)=>sources.delete(id),
   addLayer:(row:{id:string;source:string},before:string)=>{
     assert(sources.has(row.source));layers.splice(layers.indexOf(before),0,row.id);
   },
   removeLayer:(id:string)=>layers.splice(layers.indexOf(id),1),
 } as unknown as WebMap;
 setWebImagery(map,true,false);setWebImagery(map,true,false);
 assert.deepEqual(layers,['road_minor',imagery.layer,aerialStreets+'-edge',aerialStreets,...initial.slice(1)]);
 setWebImagery(map,false,false);
 assert.deepEqual(layers,initial);assert.deepEqual([...sources],['openmaptiles']);
});

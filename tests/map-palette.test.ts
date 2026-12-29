// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import type {Map as WebMap,StyleSpecification} from 'maplibre-gl';
import {nightPaint,nightStyle,defaultStyle} from '../src/core/mapPalette';
import {loadWebBase,setWebAppearance} from '../src/services/webMapPalette';

const day={
  version:8 as const,sources:{},layers:[
    {type:'background',id:'background',paint:{'background-color':'white'}},
    {type:'line',id:'road_minor',source:'vector',paint:{'line-width':3,'line-color':'#FFAABB'}},
    {type:'fill-extrusion',id:'building-3d',source:'vector',paint:{'fill-extrusion-height':28}},
    {type:'symbol',id:'poi_transit',source:'vector',layout:{'text-field':'{name}'}},
    {type:'raster',id:'velunivo-imagery',source:'raster'},
    {type:'line',id:'velunivo-route',source:'route',paint:{'line-color':'#55e5b0'}},
  ],
};

test('night map keeps source, label text, line width, buildings, imagery and route artwork',()=>{
  const night=nightStyle(day);
  assert.notEqual(night.layers[0].paint?.['background-color'],'white');
  assert.equal(day.layers[0].paint?.['background-color'],'white');
  assert.equal(night.layers[1].paint?.['line-width'],3);
  assert.equal(night.layers[2].paint?.['fill-extrusion-height'],28);
  assert.deepEqual(night.layers[3].layout,day.layers[3].layout);
  assert.equal(night.layers[4],day.layers[4]);
  assert.equal(night.layers[5],day.layers[5]);
  assert.equal(night.sources,day.sources);
});
test('road hierarchy, parks, rail and labels keep distinct colours without touching custom paint',()=>{
  const colors=['road_minor','road_motorway','road_motorway_casing','bridge_trunk_primary','bridge_transit_rail',
    'bridge_major_rail_hatching','road_secondary_tertiary','road_path_pedestrian','waterway_river','aeroway_taxiway',
    'boundary_2','tunnel_major','park_outline'].map(id=>nightPaint({type:'line',id})?.['line-color']);
  assert.ok(colors.every(color=>color?.startsWith('#')));
  assert.equal(new Set(colors).size,colors.length);
  for(const id of ['building','park','water','landcover_grass'])
    assert.ok(nightPaint({id,type:'fill'})?.['fill-color']);
  for(const id of ['label_city','water_name_point','poi_transit','highway-name-major'])
    assert.ok(nightPaint({id,type:'symbol'})?.['text-color']);
  assert.equal(nightPaint({type:'symbol',id:'highway-shield'}),undefined);
  assert.equal(nightPaint({type:'fill',id:'velunivo-scratch'}),undefined);
});
test('web appearance is reversible, scoped per map and does not reload the tiles or overlays',()=>{
  const changes:unknown[][]=[];
  let loads=0,painted:StyleSpecification|undefined;
  const map={
    setStyle(url:string,options:{transformStyle(prev:undefined,next:StyleSpecification):StyleSpecification}){
      assert.equal(url,defaultStyle);
      loads++;
      painted=options.transformStyle(undefined,day as StyleSpecification);
    },
    getLayer:(id:string)=>day.layers.find(layer=>layer.id===id),
    setPaintProperty:(...args:unknown[])=>changes.push(args),
  } as unknown as WebMap;
  setWebAppearance(map,false);
  loadWebBase(map,true);
  assert.notEqual(painted?.layers[0],day.layers[0]);
  setWebAppearance(map,true);
  assert.equal(changes.length,0);
  setWebAppearance(map,false);
  assert.deepEqual(changes[0],['background','background-color','white']);
  assert.ok(changes.every(([id])=>!String(id).startsWith('velunivo-')));
  setWebAppearance(map,true);
  assert.equal(loads,1);
  loadWebBase(map,false);
  assert.equal(painted?.layers[0],day.layers[0]);
});

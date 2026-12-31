// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Map as WebMap} from 'maplibre-gl';
import {imagery} from '../src/core/mapDisplay';
import {isAerialSource,updateAerialDetail} from '../src/services/aerialDetail';

test('only request nearby surveys above global imagery and below street labels and routes',()=>{
  const layers=['ground',imagery.layer,'roads','labels','ride-selected'];
  const baseline=layers.slice();
  const sources=new Map<string,{tiles:string[];attribution:string}>();
  let zoom=16,lon=12.4924,lat=41.8911,span=.005,count=0;
  const map={
    getBounds:()=>({getWest:()=>lon-span,getSouth:()=>lat-span,getNorth:()=>lat+span,getEast:()=>lon+span}),
    getZoom:()=>zoom,
    getLayer:(id:string)=>layers.includes(id),
    getSource:(id:string)=>sources.get(id),
    addSource:(id:string,config:{tiles:string[];attribution:string})=>{
      assert(!sources.has(id));assert(isAerialSource(id));
      assert(config.tiles[0].endsWith('GoogleMapsCompatible/{z}/{y}/{x}'));
      assert.match(config.attribution,/AGEA.*CC BY 4.0/);
      sources.set(id,config);count++;
    },
    getStyle:()=>({layers:layers.map(id=>({id}))}),
    addLayer:(row:{id:string},before:string)=>layers.splice(layers.indexOf(before),0,row.id),
    removeLayer:(id:string)=>layers.splice(layers.indexOf(id),1),
    removeSource:(id:string)=>{assert(!layers.includes(id));sources.delete(id);},
  } as unknown as WebMap;
  function check(years:number[]){
    updateAerialDetail(map,true);
    assert.deepEqual([...sources.keys()].map(id=>Number(id.slice(-4))).sort(),years);
    assert.deepEqual(layers.filter(x=>!isAerialSource(x)),baseline);
    for(const id of sources.keys())assert(layers.indexOf(id)>1 && layers.indexOf(id)<layers.indexOf('roads'));
  }
  check([2023]);check([2023]);assert.equal(count,1);
  lon=9.19;lat=45.46;check([2024]);
  lon=11.25;lat=43.77;check([2022]);
  span=2;check([2022,2023,2024]);
  zoom=9;check([]);
  lon=2.35;lat=48.85;span=.003;zoom=16;check([]);
  lon=12.49;lat=41.89;check([2023]);
  updateAerialDetail(map,false);
  assert.deepEqual(layers,baseline);assert.equal(sources.size,0);
  layers.splice(1,1);
  updateAerialDetail(map,true);assert.equal(sources.size,0);
  assert.equal(isAerialSource(undefined),false);
  assert.equal(isAerialSource('ride-selected'),false);
});

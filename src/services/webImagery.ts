// SPDX-License-Identifier: AGPL-3.0-only
import type {Map as WebMap} from 'maplibre-gl';
import {imagery,imageryInsertion,imageryPaint} from '../core/mapDisplay';

export const terrainSource='velunivo-terrain';
export const aerialStreets='velunivo-aerial-streets';

// The global photo layer has no street-scale detail. Keep thin, sharp road
// references over it in both projections, below labels and ride overlays.
// Reuse the loaded vector tiles. Don't assume a third-party style has them.
function hybridStreets(map: WebMap, before?: string) {
  if (!map.getSource('openmaptiles') || !map.getLayer('road_minor')) return;
  const streets = ['motorway','trunk','primary','secondary','tertiary','minor','service','track','path'];
  for (const casing of [true,false]) {
    const id = casing ? aerialStreets+'-edge' : aerialStreets;
    if (map.getLayer(id)) continue;
    map.addLayer({
      id, type:'line', source:'openmaptiles','source-layer':'transportation',minzoom:11,
      filter:['all',['==',['geometry-type'],'LineString'],['in',['get','class'],['literal',streets]],
        ['!=',['get','brunnel'],'tunnel']],
      layout:{'line-cap':'round','line-join':'round'},
      paint:{
        'line-color':casing?'#13262f':'#fff7dd',
        'line-width':['interpolate',['linear'],['zoom'],11,casing?1:0.5,15,casing?2.8:1.2,19,casing?5:3],
        'line-opacity':['interpolate',['linear'],['zoom'],11,0,13,casing ? .22 : .42,16,casing ? .42 : .68],
      },
    },before);
  }
}

// OpenFreeMap's Liberty style also draws opaque rooftops at zero pitch.
// A flat satellite view should show the photograph. Retain the original
// expression on the map instance so switching back restores the exact style.
function buildingOpacity(map:WebMap) {
  return map.getPaintProperty('building-3d','fill-extrusion-opacity');
}
const originalOpacity=new WeakMap<WebMap,ReturnType<typeof buildingOpacity>>();
function adjustBuildings(map:WebMap,enabled:boolean,tilted:boolean){
  if(map.getLayer('building-3d')?.type!=='fill-extrusion')return;
  if(enabled){
    if(!originalOpacity.has(map))originalOpacity.set(map,buildingOpacity(map));
    map.setPaintProperty('building-3d','fill-extrusion-opacity',tilted?0.36:0);
  }else if(originalOpacity.has(map)){
    map.setPaintProperty('building-3d','fill-extrusion-opacity',originalOpacity.get(map));
    originalOpacity.delete(map);
  }
}

// The base vector style stays mounted so rider overlays, the camera and
// tap handlers survive toggles. Unmount unused sources to stop tile traffic.
export function setWebImagery(map:WebMap,enabled:boolean,tilted:boolean){
  if(enabled&&!map.getSource(imagery.source)){
    map.addSource(imagery.source,{type:'raster',tiles:imagery.tiles,tileSize:imagery.tileSize,
      maxzoom:imagery.maxzoom,attribution:imagery.attribution});
  }
  if(enabled&&!map.getLayer(imagery.layer)){
    const before=imageryInsertion(map.getStyle().layers??[]);
    map.addLayer({id:imagery.layer,type:'raster',source:imagery.source,paint:{...imageryPaint,'raster-opacity':1,'raster-fade-duration':0}},before);
    hybridStreets(map,before);
  }
  adjustBuildings(map,enabled,tilted);
  if(enabled&&tilted){
    if(!map.getSource(terrainSource)){
      map.addSource(terrainSource,{type:'raster-dem',encoding:'terrarium',tileSize:256,maxzoom:13,
        tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        attribution:'<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain data and credits · Mapzen, USGS, NASA and other providers</a>'});
    }
    if(!map.getTerrain())map.setTerrain({source:terrainSource,exaggeration:1});
  }else if(map.getSource(terrainSource)){
    if(map.getTerrain()?.source===terrainSource)map.setTerrain(null);
    map.removeSource(terrainSource);
  }
  if(!enabled){
    for(const id of [aerialStreets,aerialStreets+'-edge',imagery.layer]){
      if(map.getLayer(id))map.removeLayer(id);
    }
    if(map.getSource(imagery.source))map.removeSource(imagery.source);
  }
}

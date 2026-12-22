// SPDX-License-Identifier: AGPL-3.0-only
import type {Map as WebMap} from 'maplibre-gl';
import {imagery,imageryInsertion,imageryPaint} from '../core/mapDisplay';

export const terrainSource='velunivo-terrain';

// The base vector style stays mounted so rider overlays, the camera and
// tap handlers survive toggles. Unmount unused sources to stop tile traffic.
export function setWebImagery(map:WebMap,enabled:boolean,tilted:boolean){
  if(enabled&&!map.getSource(imagery.source)){
    map.addSource(imagery.source,{type:'raster',tiles:imagery.tiles,tileSize:imagery.tileSize,
      maxzoom:imagery.maxzoom,attribution:imagery.attribution});
  }
  if(enabled&&!map.getLayer(imagery.layer)){
    const before=imageryInsertion(map.getStyle().layers??[]);
    map.addLayer({id:imagery.layer,type:'raster',source:imagery.source,paint:imageryPaint},before);
  }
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
    if(map.getLayer(imagery.layer))map.removeLayer(imagery.layer);
    if(map.getSource(imagery.source))map.removeSource(imagery.source);
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
import type {Map as WebMap} from 'maplibre-gl';
import {imagery} from '../core/mapDisplay';
import footprints from './italyImageryBounds.json';

// Derived bounds © AGEA 2022–24, CC BY 4.0. See scripts/italy-imagery-bounds.mjs.
const years=Object.entries(footprints);
const prefix='velunivo-ortho-';
export const isAerialSource=(id?:string)=>!!id && years.some(([year])=>id===prefix+year);
const credit='<a href="https://geoportale.agea.gov.it/">Ortofoto AGEA 2022–2024</a> · '+
  '<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>';

/** Leave EOX underneath so blank edges or a missing tile never erase the map.
 * Test the whole viewport, including the horizon in pitched views. Avoid
 * requesting every survey year for every tile in the country. */
export function updateAerialDetail(map:WebMap,enabled:boolean) {
  const view=enabled && map.getZoom()>=11 ? map.getBounds() : undefined;
  const bounds=view && [view.getWest(),view.getSouth(),view.getEast(),view.getNorth()];
  let before:string|undefined;
  for(const [year,areas] of years){
    const id=prefix+year;
    const needed=bounds && areas.some(([w,s,e,n])=>w<=bounds[2] && e>=bounds[0] && s<=bounds[3] && n>=bounds[1]);
    if(!needed){
      if(map.getLayer(id))map.removeLayer(id);
      if(map.getSource(id))map.removeSource(id);
      continue;
    }
    if(map.getLayer(id))continue;
    if(!before){
      const layers=map.getStyle().layers;
      const index=layers.findIndex(layer=>layer.id===imagery.layer);
      if(index<0)return;
      before=layers.slice(index+1).find(layer=>!isAerialSource(layer.id))?.id;
    }
    const url='https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_'+year+
      '/ImageServer/WMTS/tile/1.0.0/AgEA_Ortofoto_AgEA_'+year+'/default/GoogleMapsCompatible/{z}/{y}/{x}';
    if(!map.getSource(id))map.addSource(id,{
      type:'raster',tileSize:256,tiles:[url],bounds:[6.5,35,19,47.25],
      minzoom:12,maxzoom:18,attribution:credit,
    });
    map.addLayer({id,source:id,type:'raster',minzoom:11,paint:{'raster-fade-duration':0}},before);
  }
}

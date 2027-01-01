// SPDX-License-Identifier: AGPL-3.0-only
import {routeBounds} from './geo';
import type {Coord} from './types';

type CameraPadding={top:number;right:number;bottom:number;left:number};

// Use the very same bounds and insets for MapLibre's first frame and
// subsequent overview requests. Loading a style can delay the first fit.
export function routeViewport(points:Coord[]|undefined,padding?:CameraPadding){
  if(!points?.length)return;
  return {bounds:routeBounds(points),padding:padding??{top:40,bottom:40,left:40,right:40}};
}

// Sentinel-2 cloudless 2016, CC BY 4.0. WMTS takes row (y) before column (x).
// Do not substitute newer, non-commercial vintages or cache in offline packs.
export const imagery = {
  source:'velunivo-satellite',layer:'velunivo-imagery',
  tiles:['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'],
  tileSize:256, maxzoom:14,
  attribution:'<a href="https://cloudless.eox.at/">Sentinel-2 cloudless</a> by <a href="https://eox.at/">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2016) · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
};
export const imageryPaint = {'raster-opacity':0.92,'raster-fade-duration':160};
export function appleMapType(satellite:boolean, tilted:boolean, transit?:boolean){
  if(satellite)return tilted?'hybridFlyover':'hybrid';
  return transit?'standard':'mutedStandard';
}

export type MapToolsProps={
  tools?:'toolbar'|'compact'|'preview';
  toolsTop?:number;
  /** Override when using a custom top position on a full-bleed map. */
  toolsRight?:number;
  tilted?:boolean;
  areaSelection?:unknown;
  /** Frame a location picker immediately instead of flying in from the world view. */
  locationPicker?:boolean;
};
export function mapViewMode(props:MapToolsProps, defaultTilt:boolean){
  // The download rectangle is projected to a geographic box, so it stays flat.
  const allowTilt=!props.areaSelection && props.tools!=='preview';
  return {compact:!props.tools||props.tools==='compact',allowTilt,
    tilted:allowTilt&&(props.tilted??defaultTilt)};
}
type StyleRow={id:string;type?:string};
export function imageryInsertion(layers:StyleRow[]){
  // Keep the basemap's volumetric buildings, labels and all app overlays above imagery.
  return layers.find(row=>row.type==='fill-extrusion'||row.id==='waterway_line_label'||
    /^(ride-|velunivo-|scratch-|planning$|traffic$)/.test(row.id))?.id;
}

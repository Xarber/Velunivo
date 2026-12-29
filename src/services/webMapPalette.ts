// SPDX-License-Identifier: AGPL-3.0-only
import type {Map as WebMap,StyleSpecification} from 'maplibre-gl';
import {defaultStyle,nightPaint,nightStyle} from '../core/mapPalette';
import {mapStyle} from '../components/mapConfig';

type PaintArgs=Parameters<WebMap['setPaintProperty']>;
const bases=new WeakMap<WebMap,{original:StyleSpecification;dark:boolean}>();

/** Transform the provider's original response in place in the loader, before
 * first paint. No second request or duplicate map on an appearance change. */
export function loadWebBase(map:WebMap,dark:boolean) {
  if(mapStyle!==defaultStyle){map.setStyle(mapStyle);return;}
  map.setStyle(mapStyle,{transformStyle:(_,style)=>{
    bases.set(map,{original:style,dark});
    return dark?nightStyle(style):style;
  }});
}
export function setWebAppearance(map:WebMap,dark:boolean) {
  const state=bases.get(map);
  if(!state||state.dark===dark)return;
  for(const layer of state.original.layers) {
    const patch=nightPaint(layer);
    if(!patch||!map.getLayer(layer.id))continue;
    const original=layer.paint as Record<string,PaintArgs[2]>|undefined;
    for(const [property,color] of Object.entries(patch)){
      // Passing the provider's original expression preserves zoom stops.
      // An absent property resets to its style specification default.
      const value=dark?color:original?.[property];
      map.setPaintProperty(layer.id,property as PaintArgs[1],value as PaintArgs[2]);
    }
  }
  state.dark=dark;
}

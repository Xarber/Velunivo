// SPDX-License-Identifier: AGPL-3.0-only
import type {StyleSpecification} from '@maplibre/maplibre-react-native';
import {mapStyle} from '../components/mapConfig';
import {lazyResource} from '../core/lazyResource';
import {nightStyle,defaultStyle} from '../core/mapPalette';
import {useLazyResource} from './useLazyResource';

// MapLibre Native accepts a style object. Share one transformed style across
// the whole session, including all visible Android thumbnails. Downloaded
// packs must keep their exact installed source and need no connection.
const night=lazyResource(async()=>{
  const controller=new AbortController();
  const limit=setTimeout(()=>controller.abort(),3500);
  try{
    const response=await fetch(defaultStyle,{signal:controller.signal,credentials:'omit'});
    if(!response.ok)throw new Error('Map style unavailable');
    const style:StyleSpecification=await response.json();
    if(style?.version!==8||!Array.isArray(style.layers)||!style.sources?.openmaptiles)
      throw new Error('Unexpected base style');
    return nightStyle(style);
  }finally{clearTimeout(limit);}
});
export function useNativeMapStyle(dark:boolean,offlineStyle?:string){
  const apply=!offlineStyle&&dark&&mapStyle===defaultStyle;
  const state=useLazyResource(night,apply);
  if(!apply||state.status==='error')return offlineStyle||mapStyle;
  return state.status==='ready'?state.value:null;
}

// SPDX-License-Identifier: AGPL-3.0-only
import React,{memo,useMemo} from 'react';
import {t} from '../i18n/core';
import RideMap from './RideMap';
import type {Route} from '../core/types';
import MapPreviewFrame from './MapPreviewFrame';

const padding={top:16,bottom:16,left:16,right:16};
export default memo(function RoutePreview({route,height=170}:{route:Route;height?:number}){
  const routes=useMemo(()=>[route],[route]);
  return <MapPreviewFrame label={t(`Map preview of ${route.name}`)} height={height}>
    <RideMap tools="preview" routes={routes} selected={route} follow={false} overview fitPadding={padding}/>
  </MapPreviewFrame>;
});

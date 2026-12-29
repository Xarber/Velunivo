// SPDX-License-Identifier: AGPL-3.0-only
import React,{memo} from 'react';
import {t} from '../i18n/core';
import type {Route} from '../core/types';
import MapPreviewFrame from './MapPreviewFrame';

export default memo(function RoutePreview({route,height=170}:{route:Route;height?:number}){
  return <MapPreviewFrame label={t(`Map preview of ${route.name}`)} height={height} route={route} />;
});

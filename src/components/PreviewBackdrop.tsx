// SPDX-License-Identifier: AGPL-3.0-only
// Android. One noninteractive base layer per intersecting thumbnail. These
// views never subscribe to rider positions, heading, traffic or scratch data.
import React, {memo,useState} from 'react';
import {StyleSheet,View} from 'react-native';
import {Map,Camera,Layer,RasterSource} from '@maplibre/maplibre-react-native';
import {imagery,imageryPaint} from '../core/mapDisplay';
import {previewCamera} from '../core/previewGeometry';
import {mapStyle} from './mapConfig';
import {useNativeMapStyle} from '../services/useNativeMapStyle';
import {usePalette} from './ui';
import type {PreviewProps} from './PreviewPath';

function StaticBackground(props: PreviewProps & {center: [number, number]; zoom: number}) {
  const [ready,setReady] = useState(false);
  const base=useNativeMapStyle(usePalette().dark);
  if(!base&&!ready)return null;
  return <View style={[StyleSheet.absoluteFill, {opacity:ready ? 1 : 0}]}>
    <Map style={{flex:1}} mapStyle={base??mapStyle} preferredFramesPerSecond={15} compass={false}
      touchPitch={false} touchZoom={false} touchRotate={false} dragPan={false} doubleTapZoom={false}
      attributionPosition={{top:4,right:6}} logoPosition={{bottom:4,left:6}}
      onDidFinishLoadingMap={()=>setReady(true)}>
      <Camera initialViewState={{center:props.center,zoom:props.zoom}} />
      {ready && props.satellite && <RasterSource id={imagery.source} tiles={imagery.tiles}
        maxzoom={imagery.maxzoom} tileSize={imagery.tileSize} attribution={imagery.attribution}>
        <Layer id={imagery.layer} type="raster" paint={imageryPaint}
          beforeId={mapStyle.includes('openfreemap.org/styles/liberty')?'building-3d':undefined}/>
      </RasterSource>}
    </Map>
  </View>;
}

export default memo(function PreviewBackdrop(props: PreviewProps) {
  const camera = previewCamera(props.shape,props.width,props.height);
  return camera ? <StaticBackground key={camera.bounds.join(',')} {...props} center={camera.center} zoom={camera.zoom}/> : null;
});

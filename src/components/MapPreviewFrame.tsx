// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import {useIsFocused} from 'expo-router';
import React, {memo, useMemo, useState} from 'react';
import {Platform, View} from 'react-native';
import {previewShape, type PreviewInput, type PreviewShape} from '../core/previewGeometry';
import {useStore} from '../services/store';
import {usePalette} from './ui';
import {usePreviewVisible} from './PreviewWindow';
import PreviewPath from './PreviewPath';
import PreviewBackdrop from './PreviewBackdrop';

type FrameProps = PreviewInput & {height: number; label: string};

// Only the visible surface observes the display setting. Rebuilding the store
// for a live fix must not re-fit a route or start another snapshot.
function VisibleMap({shape,width,height}: {shape: PreviewShape; width: number; height: number}) {
  const {navigationOptions: {satellite}} = useStore();
  const p = usePalette();
  const props = {width,height,shape,accent: p.accentDark,satellite: !!satellite,dark: p.dark};
  return <>
    {Platform.OS === 'ios' && <PreviewPath {...props} />}
    <PreviewBackdrop {...props} />
    {Platform.OS !== 'ios' && <PreviewPath {...props} />}
  </>;
}

export default memo(function MapPreviewFrame({height,label,route,bounds,place}: FrameProps) {
  const p = usePalette();
  const visible = usePreviewVisible();
  const focused = useIsFocused();
  const [width,setWidth] = useState(0);
  const shape = useMemo(() => previewShape({route, bounds, place}), [route,bounds,place]);
  return <View accessibilityLabel={label} role={Platform.OS==='web'?'group':'img'} pointerEvents={Platform.OS === 'web' ? 'box-none' : 'none'}
    onLayout={e => setWidth(Math.floor(e.nativeEvent.layout.width))}
    style={{height,backgroundColor:p.line,overflow:'hidden',borderRadius:15,alignItems:'center',justifyContent:'center'}}>
    {shape && width >= 48 && visible && focused && <VisibleMap shape={shape} width={width} height={height} />}
    {!shape && <Ionicons name="map-outline" size={30} color={p.muted} />}
  </View>;
});

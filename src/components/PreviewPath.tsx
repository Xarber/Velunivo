// SPDX-License-Identifier: AGPL-3.0-only
import React, {memo} from 'react';
import {StyleSheet} from 'react-native';
import Svg, {Circle, Polyline} from 'react-native-svg';
import {previewCamera, type PreviewShape} from '../core/previewGeometry';
import type {Coord} from '../core/types';

export type PreviewProps = {
  shape: PreviewShape;
  width: number;
  height: number;
  accent: string;
  satellite: boolean;
  dark: boolean;
};

// Retain the actual track while tiles load, when offline, and for quickly
// scrolled rows. It is intentionally a path with no invented streets.
export default memo(function PreviewPath({shape, width, height, accent}: PreviewProps) {
  const camera = previewCamera(shape, width, height);
  if (!camera) return null;
  const line = (points: Coord[], color: string) => {
    if (points.length < 2) return null;
    const geometry = points.map(p => {
      const [x,y] = camera.point(p);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    return <>
      <Polyline points={geometry} stroke="#24383B" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth={6}/>
      <Polyline points={geometry} stroke={color} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth={4}/>
    </>;
  };
  const dot = (p: Coord | undefined, color: string, radius: number) => {
    if (!p) return null;
    const [cx,cy] = camera.point(p);
    return <Circle cx={cx} cy={cy} r={radius} fill={color} stroke="white" strokeWidth={2}/>;
  };
  return <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
    {line(shape.returning, '#A7AFBA')}
    {line(shape.outbound, accent)}
    {dot(shape.outbound[0], accent, 5)}
    {dot(shape.returning.at(-1) ?? shape.outbound.at(-1), '#DE5147', 5)}
    {dot(shape.place, accent, 8)}
    {shape.stops.map((stop, i) => <React.Fragment key={i}>{dot(stop, '#24383B', 4)}</React.Fragment>)}
  </Svg>;
});

// SPDX-License-Identifier: AGPL-3.0-only
import {requireNativeView,requireOptionalNativeModule} from 'expo';
import React, {memo} from 'react';
import {StyleSheet,type ViewProps} from 'react-native';
import {previewCamera} from '../core/previewGeometry';
import type {PreviewProps} from './PreviewPath';

const name = 'VelunivoLibraryMap';
const Snapshot = requireOptionalNativeModule(name)
  ? requireNativeView<ViewProps & {request: string}>(name)
  : null;

export default memo(function PreviewBackdrop({shape,width,height,accent,dark,satellite}: PreviewProps) {
  const camera = previewCamera(shape,width,height);
  // A development binary predating this view can still display the path.
  if (!Snapshot || !camera) return null;
  const request = JSON.stringify({...shape, bounds:camera.bounds, accent,dark,satellite});
  return <Snapshot pointerEvents="none" style={StyleSheet.absoluteFill} request={request} />;
});

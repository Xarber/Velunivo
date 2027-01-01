// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {ActivityIndicator, View} from 'react-native';
import 'maplibre-gl/dist/maplibre-gl.css';
import {mapViewMode} from '../core/mapDisplay';
import {lazyResource} from '../core/lazyResource';
import {useLazyResource} from '../services/useLazyResource';
import {useStore} from '../services/store';
import MapDisplayTools from './MapDisplayTools';
import type {MapProps} from './MapSurface.web';
import Text from './LocalizedText';
import {t} from '../i18n/core';
import {IconButton, usePalette} from './ui';

const mapSurface = lazyResource(() => import('./MapSurface.web').then((m) => m.default));

export default function RideMap(props: MapProps) {
  const p = usePalette();
  const mode = mapViewMode(props, useStore().navigationOptions.tilted);
  const resource = useLazyResource(mapSurface);
  if (resource.status !== 'ready') {
    return (
      <View
        style={{
          flex: 1,
          minHeight: 0,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          backgroundColor: p.bg,
        }}
      >
        {resource.status === 'error' ? (
          <>
            <Text accessibilityRole="alert" style={{color: p.muted}}>
              {t('Map unavailable')}
            </Text>
            <IconButton
              icon="refresh-outline"
              label={t('Refresh')}
              onPress={() => void mapSurface.start()}
            />
          </>
        ) : (
          <ActivityIndicator accessibilityLabel={t('Loading map')} color={p.accent} />
        )}
      </View>
    );
  }
  const BrowserMap = resource.value;
  const surface = <BrowserMap {...props} tilted={mode.tilted} />;
  if (!mode.compact) return surface;
  return (
    <View style={{flex: 1}}>
      {surface}
      <MapDisplayTools {...mode} top={props.toolsTop} right={props.toolsRight} />
    </View>
  );
}

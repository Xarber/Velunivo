// SPDX-License-Identifier: AGPL-3.0-only
import type Ionicons from '@expo/vector-icons/Ionicons';
import type {SyncSection,SyncStep} from '../core/accountSyncStatus';
import {t} from '../i18n/core';

type Icon = keyof typeof Ionicons.glyphMap;
export function categoryPresentation(category: SyncSection): [string, Icon] {
  switch (category) {
    case 'pairings': return [t('Bluetooth pairing'), 'bluetooth-outline'];
    case 'summaries': return [t('Ride insights'), 'stats-chart-outline'];
    case 'settings': return [t('Settings'), 'settings-outline'];
    case 'vehicles': return [t('Vehicles'), 'bicycle-outline'];
    case 'saved-places': return [t('Saved places'), 'location-outline'];
    case 'saved-routes': return [t('Saved routes'), 'navigate-outline'];
    case 'recorded-rides': return [t('Recorded rides'), 'time-outline'];
    case 'exploration': return [t('Exploration history'), 'compass-outline'];
  }
}

export function operationLabel({category,stage}:SyncStep){
  if(category==='recorded-rides'){
    switch(stage){
      case 'checking': return t('Checking recorded rides…');
      case 'preparing': return t('Preparing recorded rides…');
      case 'uploading': return t('Uploading recorded rides…');
      case 'downloading': return t('Downloading recorded rides…');
      case 'retrying': return t('Retrying ride transfer…');
      case 'finishing': return t('Saving ride history…');
    }
  }
  return category?categoryPresentation(category)[0]:t('Syncing…');
}

// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useSyncExternalStore} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {Coord} from '../core/types';
import {viewportHint} from '../core/viewportHint';

const key='last-map-position-v1';
const hint=viewportHint(()=>AsyncStorage.getItem(key), json=>AsyncStorage.setItem(key,json));

/** Write only from local GPS screens. Playback, shared riders and previews
 * render other people's or historical positions, never the next cold start. */
export function useRememberMapPosition(position?:Coord) {
  useEffect(()=>{
    if (process.env.EXPO_PUBLIC_CAPTURE_FIXTURES!=='1') hint.remember(position);
  },[position]);
}

export function forgetMapHint(){return hint.clear(()=>AsyncStorage.removeItem(key));}

export function useInitialMapLocation() {
  return useSyncExternalStore(hint.subscribe, hint.snapshot, hint.snapshot);
}

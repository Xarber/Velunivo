// SPDX-License-Identifier: AGPL-3.0-only
import {useSyncExternalStore} from 'react';
import {AppState} from 'react-native';

function subscribe(notify: () => void) {
  const listener = AppState.addEventListener('change', notify);
  return () => listener.remove();
}
const active = () => AppState.currentState === 'active';
export const useForeground = () => useSyncExternalStore(subscribe, active, () => false);

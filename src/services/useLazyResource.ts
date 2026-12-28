// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect, useSyncExternalStore} from 'react';
import type {LazyResource} from '../core/lazyResource';

export function useLazyResource<T>(source: LazyResource<T>, enabled = true) {
  const state = useSyncExternalStore(source.subscribe, source.snapshot, source.snapshot);
  useEffect(() => {
    if (enabled && source.snapshot().status === 'idle') void source.start();
  }, [source, enabled]);
  return state;
}

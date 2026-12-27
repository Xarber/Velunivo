// SPDX-License-Identifier: AGPL-3.0-only
import {useCallback,useSyncExternalStore} from 'react';
import {markerOpacity,nextMarkerFade} from '../core/mapFreshness';

/** A silent GPS stop must fade too, with no recurring work in a static preview. */
export function useMarkerOpacity(locationAt:number|undefined,presenceAt?:number,fallback=1) {
  const subscribe = useCallback((notify:()=>void) => {
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const ms = nextMarkerFade(locationAt, presenceAt);
      if (ms !== null) timer = setTimeout(() => {
        schedule();
        notify();
      }, ms);
    }
    schedule();
    return () => clearTimeout(timer);
  }, [locationAt, presenceAt]);
  const snapshot = useCallback(() => locationAt === undefined && presenceAt === undefined
    ? fallback : markerOpacity(locationAt, presenceAt), [locationAt,presenceAt,fallback]);
  return useSyncExternalStore(subscribe,snapshot,()=>fallback);
}

// SPDX-License-Identifier: AGPL-3.0-only
import type * as Location from 'expo-location';
import {observeVehiclePosition} from './vehiclePosition';
import {browserPosition} from './browserLocationTimestamp';

const options = {enableHighAccuracy: true, maximumAge: 0, timeout: 12000};
const hidden = () => document.visibilityState === 'hidden';

// A watch is the primary source. A quiet watch gets a single outstanding
// position request. Recover the watch itself after a suspended WebKit page.
export async function watchLocation(
  _options: Parameters<typeof Location.watchPositionAsync>[0],
  receive: (p: Location.LocationObject) => void,
  error?: (message: string) => void,
): Promise<Location.LocationSubscription> {
  const geo = navigator.geolocation;
  if (!geo) throw new Error('GPS unavailable');
  let closed = false, denied = false, watch: number | undefined;
  let generation = 0, request = 0, pendingUntil = 0, lastSample = -Infinity;
  let lastWatch = Date.now(), lastAttempt = -Infinity;
  const clear = () => {
    generation++;
    request++;
    pendingUntil = 0;
    if (watch !== undefined) geo.clearWatch(watch);
    watch = undefined;
  };
  const failed = (e?: GeolocationPositionError) => {
    if (closed || denied || hidden()) return;
    if (e?.code === 1) {
      denied = true;
      clear();
      error?.('Location permission denied');
    } else if (Date.now() - lastSample >= 15000) {
      error?.(e?.message || 'GPS unavailable');
    }
  };
  function deliver(p: GeolocationPosition, fromWatch: boolean) {
    if (closed || denied || hidden()) return;
    const now = Date.now(), position = browserPosition(p, now, 30000);
    // Duplicate cached results must not postpone recovery or move GPS time backwards.
    if (!position || position.timestamp <= lastSample) return;
    const {timestamp} = position;
    lastSample = timestamp;
    if (fromWatch && now - timestamp < 4000) {
      lastWatch = now;
      request++;
      pendingUntil = 0;
    }
    observeVehiclePosition(position);
    receive(position);
  }
  function start() {
    if (closed || denied || hidden()) return;
    const token = ++generation;
    lastWatch = Date.now();
    try {
      const id = geo.watchPosition(
        p => { if (token === generation) deliver(p, true); },
        e => { if (token === generation) failed(e); },
        options,
      );
      if (token === generation) watch = id;
      else geo.clearWatch(id);
    } catch { failed(); }
  }
  function recover() {
    const now = Date.now();
    if (closed || denied || hidden()) return;
    if (now - lastWatch >= 20000) {
      clear();
      start();
    }
    if (denied || now < pendingUntil || now - lastSample < 4000 || now - lastAttempt < 4000) return;
    const token = ++request;
    lastAttempt = now;
    pendingUntil = now + 14000;
    try {
      geo.getCurrentPosition(p => {
        if (token !== request) return;
        pendingUntil = 0;
        deliver(p, false);
      }, e => {
        if (token !== request) return;
        pendingUntil = 0;
        failed(e);
      }, options);
    } catch { failed(); }
  }
  const visibility = () => {
    if (hidden()) { clear(); return; }
    if (watch === undefined) start();
    recover();
  };
  const restore = (event: PageTransitionEvent) => {
    if (!event.persisted || closed) return;
    clear();
    visibility();
  };
  start();
  const timer = setInterval(recover, 2000);
  document.addEventListener('visibilitychange', visibility);
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', restore);
  }
  return {remove() {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', visibility);
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', restore);
    }
    clear();
  }};
}

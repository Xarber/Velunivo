// SPDX-License-Identifier: AGPL-3.0-only
import {useSyncExternalStore} from 'react';

// Only mounted, time-sensitive rows need a clock. A screen with multiple
// vehicles, riders and a regroup notice still uses one timer.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let now = Date.now();
function subscribe(notify: () => void) {
  listeners.add(notify);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach(fn => fn());
    }, 5000);
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}
const idle = () => () => {};
const time = () => now;
export function useGroupClock(active = true) {
  return useSyncExternalStore(active ? subscribe : idle, time, time);
}

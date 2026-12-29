// SPDX-License-Identifier: AGPL-3.0-only
import type {
  LocationCallback,
  LocationErrorCallback,
  LocationObject,
  LocationOptions,
  LocationSubscription,
} from 'expo-location';

type FixEvent = {id: number; point?: LocationObject};
export interface SystemReceiver {
  hasPlayServices(): Promise<boolean>;
  watch(id: number, interval: number, distance: number): Promise<boolean>;
  remove(id: number): Promise<void>;
  addListener(event: 'onLocation', fn: (e: FixEvent) => void): LocationSubscription;
}

const noFix = 'GPS unavailable';
const slow = 'GPS took too long. Try again or choose a start on the map.';

export function androidPositionSource(
  receiver: SystemReceiver | null,
  expo: Pick<typeof import('expo-location'), 'getCurrentPositionAsync' | 'watchPositionAsync'>,
) {
  let nextId = 0;
  let checking: Promise<boolean> | undefined;
  async function supportsBackground() {
    if (!receiver) return true; // Older Expo clients retain their original integration.
    // Share a concurrent capability probe. Recheck on later subscriptions in
    // case the user disabled, updated or installed Play services.
    checking ??= receiver
      .hasPlayServices()
      .catch(() => false)
      .finally(() => {
        checking = undefined;
      });
    return checking;
  }

  function listen(options: LocationOptions, receive: LocationCallback, failed?: LocationErrorCallback) {
    if (!receiver) throw new Error(noFix);
    const id = ++nextId;
    let removed = false;
    const event = receiver.addListener('onLocation', ({id: key, point}) => {
      if (removed || key !== id) return;
      if (!point) {
        failed?.(noFix);
        return;
      }
      const c = point.coords;
      // Android omits absent optional Bundle fields. Keep Expo's nullable
      // contract so a missing bearing or speed isn't recorded as a zero.
      receive({
        ...point,
        coords: {
          ...c,
          speed: c.speed ?? null,
          heading: c.heading ?? null,
          altitude: c.altitude ?? null,
          altitudeAccuracy: c.altitudeAccuracy ?? null,
        },
      });
    });
    function remove() {
      if (removed) return;
      removed = true;
      event.remove();
      void receiver!.remove(id).catch(() => {});
    }
    const ready = receiver
      .watch(id, options.timeInterval ?? 1000, options.distanceInterval ?? 0)
      .then((active) => {
        if (!active) throw new Error(noFix);
      })
      .catch(() => {
        remove();
        throw new Error(noFix);
      });
    return {remove, ready};
  }

  async function watchPositionAsync(
    options: LocationOptions,
    receive: LocationCallback,
    failed?: LocationErrorCallback,
  ): Promise<LocationSubscription> {
    if (await supportsBackground()) {
      try {
        return await expo.watchPositionAsync(options, receive, failed);
      } catch {
        if (!receiver) throw new Error(noFix);
      }
    }
    const watch = listen(options, receive, failed);
    await watch.ready;
    return {remove: watch.remove};
  }

  async function getCurrentPositionAsync(
    options: LocationOptions = {},
    timeoutMs = 20000,
  ): Promise<LocationObject> {
    if (await supportsBackground()) {
      try {
        return await expo.getCurrentPositionAsync(options);
      } catch {
        if (!receiver) throw new Error(noFix);
      }
    }
    let watch: ReturnType<typeof listen> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await new Promise<LocationObject>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(slow)), timeoutMs);
        const fail = () => reject(new Error(noFix));
        watch = listen(
          options,
          (point) => {
            const age = Date.now() - point.timestamp;
            if (age >= -1000 && age <= 15000) resolve(point);
          },
          fail,
        );
        void watch.ready.catch(fail);
      });
    } finally {
      clearTimeout(timer);
      watch?.remove();
    }
  }
  return {watchPositionAsync, getCurrentPositionAsync, supportsBackground};
}

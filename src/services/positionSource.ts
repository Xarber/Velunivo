// SPDX-License-Identifier: AGPL-3.0-only
import * as Location from 'expo-location';

export const watchPositionAsync = Location.watchPositionAsync;
export function getCurrentPositionAsync(options: Location.LocationOptions, _timeoutMs?: number) {
  return Location.getCurrentPositionAsync(options);
}
export const supportsBackground = async () => true;

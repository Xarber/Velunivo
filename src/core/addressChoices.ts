// SPDX-License-Identifier: AGPL-3.0-only
import type { AddressResult } from './addresses';
import { distance } from './geo';
import type { SavedPlace } from './places';
import { maneuverDistance } from './rideView';
import type { Coord } from './types';

const locationKey = ([lon, lat]: Coord) => lat + ',' + lon;

/** Preserve provider order. For shared names and addresses, distinguish different entrances
 * or stations without another search or a location request. Never change a saved label. */
export function addressChoices(results: AddressResult[], places: SavedPlace[], origin: Coord | undefined, unit: 'km'|'mi') {
  const unique = new Map<string, AddressResult>();
  const counts = new Map<string, number>();
  for (const result of results) {
    const key = result.label + '\n' + locationKey(result.coordinate);
    if (unique.has(key)) continue;
    unique.set(key, result);
    counts.set(result.label, (counts.get(result.label) ?? 0) + 1);
  }
  const choices = Array.from(unique, ([key, result]) => {
    const repeated = counts.get(result.label)! > 1;
    const saved = places.some(p => p.address === result.label && locationKey(p.coordinate) === locationKey(result.coordinate));
    const meters = repeated && origin ? distance(origin, result.coordinate) : undefined;
    const range = meters !== undefined && Number.isFinite(meters) && meters >= 10 ? '≈ ' + maneuverDistance(meters, unit) : '';
    return {key, result, repeated, range, saved};
  });
  return choices.map(({key, result, repeated, range, saved}) => {
    const [lon,lat] = result.coordinate;
    let hint = range;
    if (repeated && (!range || choices.some(c => c.key !== key && c.result.label === result.label && c.range === range))) {
      hint = lat.toFixed(5) + ', ' + lon.toFixed(5);
    }
    return {key, result, hint, saved};
  });
}

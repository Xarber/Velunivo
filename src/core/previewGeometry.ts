// SPDX-License-Identifier: AGPL-3.0-only
import type {Coord, Route} from './types';
import {validCenter} from './viewportHint';

export type PreviewArea = [number, number, number, number];
export type PreviewInput = {route?: Route; place?: Coord; bounds?: PreviewArea};
export type PreviewShape = {
  bounds: PreviewArea;
  outbound: Coord[];
  returning: Coord[];
  stops: Coord[];
  place?: Coord;
};
const radians = Math.PI / 180;
const yAt = (lat: number) => Math.asinh(Math.tan(lat * radians)) / radians;
const latitude = (y: number) => Math.atan(Math.sinh(y * radians)) / radians;
const unwrap = (lon: number, anchor: number) => lon + 360 * Math.round((anchor - lon) / 360);
const maximumVertices = 1024;

// Only a preview is simplified. Keep endpoints and the exact boundary between
// the two legs. The original route, distances, analytics and export never change.
function leg(path: Coord[], start: number, end: number, anchor: number, threshold: number) {
  const result: Coord[] = [];
  let previous: Coord | undefined;
  const step = Math.max(1, Math.ceil((end - start) / (maximumVertices - 1)));
  for (let i = start; i < end; i += step) {
    const point = path[i];
    if (previous && Math.abs(unwrap(point[0], previous[0]) - previous[0]) < threshold &&
        Math.abs(point[1] - previous[1]) < threshold) continue;
    result.push([unwrap(point[0], anchor), point[1]]);
    previous = point;
  }
  result.push([unwrap(path[end][0], anchor), path[end][1]]);
  return result;
}

export function previewShape({route, place, bounds}: PreviewInput): PreviewShape | undefined {
  const points = route?.coordinates;
  const empty = {outbound: [], returning: [], stops: []};
  if (points && points.length > 1) {
    if (!validCenter(points[0])) return;
    const anchor = points[0][0];
    let w = anchor, e = anchor, n = points[0][1], s = n;
    for (const point of points) {
      // Bad points must not become a straight line joining unrelated locations.
      if (!validCenter(point)) return;
      const lon = unwrap(point[0], anchor);
      w = Math.min(w, lon);
      e = Math.max(e, lon);
      s = Math.min(s, point[1]);
      n = Math.max(n, point[1]);
    }
    const split = route?.returnStartIndex;
    const end = points.length - 1;
    const turn = split && Number.isInteger(split) && split > 0 && split < end ? split : end;
    const threshold = Math.max((e - w) * Math.cos(n * radians), n - s) / 1600;
    return {
      bounds: [w, s, e, n],
      outbound: leg(points, 0, turn, anchor, threshold),
      returning: turn === end ? [] : leg(points, turn, end, anchor, threshold),
      stops: (route?.waypoints ?? []).map(stop => stop.coordinate).filter(validCenter)
        .map(([lon,lat]) => [unwrap(lon,anchor),lat]),
    };
  }
  if (validCenter(place)) return {...empty, place, bounds: [place[0], place[1], place[0], place[1]]};
  if (bounds) {
    const [w,s,e,n] = bounds;
    if (validCenter([w,s]) && validCenter([e,n]) && n >= s) {
      return {...empty, bounds: [w, s, e < w ? e + 360 : e, n]};
    }
  }
}

/** North-up, planar thumbnails use the same camera as the offline path.
 * Extents describe the full image, including a margin for dots and credits. */
export function previewCamera(shape: PreviewShape, width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 48 || height < 48) return;
  const [west, south, east, north] = shape.bounds;
  const x = (east + west) / 2, y = (yAt(south) + yAt(north)) / 2;
  const scale = Math.max(
    (east - west) / (width - 36),
    (yAt(north) - yAt(south)) / (height - 36),
    360 / (512 * Math.pow(2, shape.place ? 14 : 16))
  );
  const dx = width * scale / 2, dy = height * scale / 2;
  const bounds: PreviewArea = [x - dx, latitude(y - dy), x + dx, latitude(y + dy)];
  return {
    bounds,
    center: [x, latitude(y)] as Coord,
    zoom: Math.log2(360 / (512 * scale)),
    point: ([lon,lat]: Coord): Coord => [width / 2 + (lon - x) / scale, height / 2 + (y - yAt(lat)) / scale],
  };
}

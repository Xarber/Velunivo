// SPDX-License-Identifier: AGPL-3.0-only
import {withStopInstructions} from './itinerary';
import {previewCount} from './libraryPreview';
import type {Route} from './types';

const indexKey = 'route-library-ids-v2';
const key = (id: string) => 'route-library-v2:' + id;
const exampleId = 'illustrative-track';
const batchSize = 12;
type Storage = {
  getItem: (key: string) => Promise<string | null>;
  multiGet: (keys: string[]) => Promise<readonly (readonly [string, string | null])[]>;
  setItem: (key: string, value: string) => Promise<unknown>;
  multiSet: (pairs: [string, string][]) => Promise<unknown>;
  removeItem: (key: string) => Promise<unknown>;
};
type NoteEdit = (key: string, removed?: boolean) => Promise<unknown>;
function valid(route: unknown): route is Route {
  if (!route || typeof route !== 'object') return false;
  const r = route as Route;
  return (
    typeof r.id === 'string' &&
    !!r.id &&
    r.id !== exampleId &&
    Array.isArray(r.coordinates) &&
    r.coordinates.length >= 2 &&
    Array.isArray(r.steps)
  );
}

/** Keep geometry off the launch path. Migration, listing and writes all
 * share a queue, even when the first use after upgrading is a save. */
export function createRouteArchive(storage: Storage, note: NoteEdit, now = Date.now) {
  let pending: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  function queue<T>(task: () => Promise<T>) {
    const next = pending.then(task);
    pending = next.then(
      () => {},
      () => {}
    );
    return next;
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const writeIndex = (ids: string[]) => storage.setItem(indexKey, JSON.stringify(ids));
  async function index(legacy?: string | null) {
    const raw = await storage.getItem(indexKey);
    if (raw !== null) {
      const ids: unknown = JSON.parse(raw);
      if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id))
        throw Error('Invalid saved route index');
      return [...new Set<string>(ids)].filter((id) => id !== exampleId);
    }
    const original = legacy === undefined ? await storage.getItem('routes-v1') : legacy;
    if (original === null) return [];
    const values: unknown = JSON.parse(original);
    if (!Array.isArray(values)) throw Error('Invalid previous saved route list');
    const routes = values.filter(valid);
    const ids = [...new Set(routes.map((route) => route.id))];
    // Never replace a complete index before every legacy body is durable.
    for (let i = 0; i < routes.length; i += batchSize)
      await storage.multiSet(routes.slice(i, i + batchSize).map((r) => [key(r.id), JSON.stringify(r)]));
    await writeIndex(ids);
    return ids;
  }
  async function list(limit: number, legacy?: string | null) {
    const ids = await index(legacy);
    let skipped = 0,
      offset = 0;
    const routes: Route[] = [];
    while (offset < ids.length && routes.length < limit) {
      const group = ids.slice(offset, offset + Math.min(limit - routes.length, batchSize));
      offset += group.length;
      const values = new Map(await storage.multiGet(group.map(key)));
      for (const id of group) {
        const value = values.get(key(id));
        if (value === undefined) throw Error('Incomplete saved route read');
        try {
          const r: unknown = value && JSON.parse(value);
          if (valid(r) && r.id === id) {
            routes.push(withStopInstructions(r));
            continue;
          }
        } catch {
          /* Leave the original data untouched if one route cannot be displayed. */
        }
        skipped++;
      }
    }
    return {routes, count: ids.length - skipped};
  }
  const load = (legacy?: string | null) => queue(async () => (await list(Infinity, legacy)).routes);
  const previews = () => queue(() => list(previewCount));
  const save = (route: Route) =>
    queue(async () => {
      if (!valid(route)) throw Error('Cannot save an invalid route');
      const ids = await index();
      const body = JSON.stringify({...withStopInstructions(route), savedAt: now()});
      await note('route:' + route.id);
      await storage.setItem(key(route.id), body);
      await writeIndex([route.id, ...ids.filter((id) => id !== route.id)]);
      notify();
    });
  const remove = (id: string) =>
    queue(async () => {
      const ids = await index();
      await note('route:' + id, true);
      await writeIndex(ids.filter((next) => next !== id));
      try {
        await storage.removeItem(key(id));
      } finally {
        notify();
      }
    });
  const recentForReplay = () => queue(async () => (await list(24)).routes);
  return {load, previews, save, remove, subscribe, recentForReplay};
}

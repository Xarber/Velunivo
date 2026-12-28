// SPDX-License-Identifier: AGPL-3.0-only
import {LOG_RETENTION_MS} from './logArchive';

export const logPrefix = 'diagnostic-log-v1:';
type Storage = {
  getAllKeys(): Promise<readonly string[]>;
  multiRemove(keys: string[]): Promise<unknown>;
};

export async function savedLogKeys(store: Storage, now = Date.now()) {
  const keep: string[] = [],
    remove: string[] = [];
  for (const key of await store.getAllKeys()) {
    if (!key.startsWith(logPrefix)) continue;
    const time = Number(key.slice(logPrefix.length).split('-')[0]);
    if (!Number.isFinite(time) || time <= 0) continue;
    if (time < now - LOG_RETENTION_MS) remove.push(key);
    else keep.push(key);
  }
  if (remove.length) await store.multiRemove(remove);
  return keep;
}

// Avoid the all-keys scan during the first frame and on every transient
// permission alert. Export always performs its own fresh retention pass.
export function logSweeper(store: Storage, now = Date.now) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | undefined;
  let last: number | undefined;
  function schedule() {
    const time = now();
    if (pending || timer || (last !== undefined && time >= last && time - last < 3600_000)) return;
    timer = setTimeout(() => {
      timer = undefined;
      pending = savedLogKeys(store, now())
        .then(
          () => {
            last = now();
          },
          () => {}
        )
        .finally(() => {
          pending = undefined;
        });
    }, 3000);
  }
  return schedule;
}

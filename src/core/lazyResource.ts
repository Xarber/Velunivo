// SPDX-License-Identifier: AGPL-3.0-only
type Phase<T> = {status: 'idle' | 'loading' | 'error'} | {status: 'ready'; value: T};
export type LazyResource<T> = ReturnType<typeof lazyResource<T>>;

/** One import for multiple maps on the same screen. A transient failure
 * leaves an explicit retry path instead of a permanently rejected promise. */
export function lazyResource<T>(load: () => Promise<T>) {
  let state: Phase<T> = {status: 'idle'};
  let pending: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  function publish(next: Phase<T>) {
    state = next;
    for (const notify of listeners) notify();
  }
  function start() {
    if (pending) return pending;
    if (state.status === 'ready') return Promise.resolve();
    pending = Promise.resolve()
      .then(load)
      .then(
        (value) => {
          pending = undefined;
          publish({status: 'ready', value});
        },
        () => {
          pending = undefined;
          publish({status: 'error'});
        }
      );
    publish({status: 'loading'});
    return pending;
  }
  return {
    snapshot: (): Phase<T> => state,
    start,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
  };
}

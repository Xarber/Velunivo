// SPDX-License-Identifier: AGPL-3.0-only
/** One platform observer while a preference is in use, even for long lists.
 * Start with the accessible fallback. A newer event must beat an in-flight read.
 */
export function displayPreference(
  read: () => Promise<boolean>,
  observe: (update: (value: boolean) => void) => () => void,
) {
  const listeners = new Set<() => void>();
  let current = true;
  let revision = 0;
  let stop: (() => void) | undefined;
  function update(value: boolean) {
    revision++;
    if (value === current) return;
    current = value;
    listeners.forEach(notify => notify());
  }
  function subscribe(notify: () => void) {
    listeners.add(notify);
    if (!stop) {
      stop = observe(update);
      const pending = revision;
      void read().then(value => {
        if (revision === pending) update(value);
      }, () => {
        if (revision === pending) update(true);
      });
    }
    return () => {
      if (!listeners.delete(notify) || listeners.size) return;
      revision++;
      stop?.();
      stop = undefined;
      current = true;
    };
  }
  return {subscribe, snapshot: () => current};
}

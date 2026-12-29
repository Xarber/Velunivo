// SPDX-License-Identifier: AGPL-3.0-only

import {previewCount} from './libraryPreview';

/** Virtualized lists keep their first batch mounted even far offscreen.
 * Subscribe only the preview inside a row. A change to row visibility should
 * never recompute the full list, route ETAs or media availability. */
export function previewWindow() {
  let visible = new Set<number>();
  const listeners = new Set<() => void>();
  return {
    active: (row: number) => visible.has(row),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    onViewableItemsChanged({viewableItems}: {viewableItems: {index: number | null}[]}) {
      const next = new Set<number>();
      for (const {index} of viewableItems) if (index != null && index >= 0) next.add(index);
      if (next.size === visible.size && [...next].every(i => visible.has(i))) return;
      visible = next;
      listeners.forEach(fn => fn());
    },
  };
}

/** A horizontal rail has three previews at most. Track the visible cards in
 * three bits, rather than relaying every content offset through React. */
export function visibleCards(offset: number, card: number, width: number, gap: number) {
  let mask = 0;
  for (let i = 0; i < previewCount; i++) {
    const x = i * (card + gap) - offset;
    if (x + card > 4 && x < width - 4) mask |= 1 << i;
  }
  return mask;
}

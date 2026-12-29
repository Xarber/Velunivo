// SPDX-License-Identifier: AGPL-3.0-only
import React, {createContext, useContext, useMemo, useState, useSyncExternalStore} from 'react';
import {Platform} from 'react-native';
import {previewWindow} from '../core/previewWindow';

const Visibility = createContext(true);
const config = {itemVisiblePercentThreshold: 1, minimumViewTime: 65};

// A web IntersectionObserver handles nested scrollers and resized windows.
export function usePreviewWindow() {
  const [rows] = useState(previewWindow);
  return useMemo(() => ({
    rows,
    props: Platform.OS === 'web' ? {} : {
      viewabilityConfig: config,
      onViewableItemsChanged: rows.onViewableItemsChanged,
    },
  }), [rows]);
}

export function PreviewRow({rows, index, children}: {
  rows: ReturnType<typeof previewWindow>; index: number; children: React.ReactNode;
}) {
  const current = () => Platform.OS === 'web' || rows.active(index);
  const visible = useSyncExternalStore(rows.subscribe, current, current);
  return <Visibility.Provider value={visible}>{children}</Visibility.Provider>;
}

export function PreviewColumn({visible, children}: {visible: boolean; children: React.ReactNode}) {
  const row = useContext(Visibility);
  return <Visibility.Provider value={row && visible}>{children}</Visibility.Provider>;
}
export const usePreviewVisible = () => useContext(Visibility);

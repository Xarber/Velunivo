import {createContext, useContext} from 'react';
import type {LaunchInfo} from '../core/firstRun';

export const LaunchContext = createContext<LaunchInfo | null>(null);
export const PreviewContext = createContext(false);
export const DeferHomeMap = createContext(false);
export function useDeferredHomeMap() {
  return useContext(DeferHomeMap);
}
export function usePreviewReady() {
  return useContext(PreviewContext);
}

const listeners = new Set<(kind: 'welcome' | 'news') => void>();
export function showIntroduction(kind: 'welcome' | 'news') {
  for (const fn of listeners) fn(kind);
}
export function subscribeIntroduction(fn: (kind: 'welcome' | 'news') => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

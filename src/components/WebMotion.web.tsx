import {usePalette} from './ui';
import React, { useSyncExternalStore } from 'react';
const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
const snapshot = () => media?.matches ?? true;
const subscribe = (notify: () => void) => {
  media?.addEventListener?.('change', notify);
  return () => media?.removeEventListener?.('change', notify);
};
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
export function motionProps(kind: string, state?: string) {
  return { dataSet: { velunivoMotion: kind, ...(state ? { motionState: state } : {}) } };
}
export default function WebMotion() {
  const p=usePalette();
  return <style>{`
    @keyframes velunivo-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes velunivo-sidebar { from { opacity: 0; transform: translateX(-16px); } to { opacity: 1; transform: translateX(0); } }
    @keyframes velunivo-content { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes velunivo-popup-in { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
    @keyframes velunivo-popup-out { from { opacity: 1; transform: translateY(0) scale(1); } to { opacity: 0; transform: translateY(10px) scale(.985); } }
    [data-velunivo-motion="sheet"] { animation: velunivo-rise 240ms cubic-bezier(0.32,0.72,0,1); }
    @media (min-width: 700px) { [data-velunivo-motion="sheet"] { animation-name: velunivo-sidebar; } }
    [data-velunivo-motion="content"] { animation: velunivo-content 185ms cubic-bezier(.23,1,.32,1); }
    [data-velunivo-motion="planner"][data-motion-state="open"] { animation: velunivo-popup-in 240ms cubic-bezier(.22,1,.36,1) both; }
    [data-velunivo-motion="planner"][data-motion-state="closed"] { animation: velunivo-popup-out 180ms cubic-bezier(0.23,1,0.32,1) both; }
    [data-velunivo-motion="button"], [data-velunivo-motion="route"] { transition: transform 135ms cubic-bezier(.23,1,.32,1), background-color 140ms ease-out, border-color 140ms ease-out, opacity 120ms ease-out; }
    @media (hover: hover) and (pointer: fine) {
      [data-velunivo-motion="button"]:not([aria-disabled="true"]):hover { opacity: .88 !important; }
      [data-velunivo-motion="route"]:hover { transform: translateY(-1px); }
    }
    [data-velunivo-motion="button"]:not([aria-disabled="true"]):active { transform: scale(.97); transition-duration: 90ms; }
    [data-velunivo-motion="field"] { transition: border-color 180ms ease, box-shadow 180ms ease; }
    [data-velunivo-motion="field"]:focus-visible { outline: 2px solid ${p.accent}; outline-offset: 2px; }
    /* A single focus ring surrounds the full Settings search field, including its icon. */
    @media (forced-colors: none) {
      [data-velunivo-motion="directory-search"]:focus { outline: none; }
      [data-velunivo-motion="directory-field"]:focus-within { box-shadow: 0 0 0 1px ${p.accent}; }
    }
    [data-velunivo-motion="row"] { transition: background-color 130ms ease-out; }
    @media (hover: hover) and (pointer: fine) {
      [data-velunivo-motion="row"]:not([aria-disabled="true"]):hover { background-color: ${p.dark?'#FFFFFF0F':'#001E290B'}; }
      /* Segments already sit on a contrasting track. Darkening/lightening
         it again makes secondary labels illegible in both appearances. */
      [data-velunivo-motion="row"][role="radio"][aria-checked="false"]:hover { background-color: ${p.bg}; }
    }
    :is([role="button"], [role="radio"], [role="link"], [role="switch"], [role="tab"]):focus-visible {
      outline: 2px solid ${p.accent}; outline-offset: -3px;
    }
    @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
      [data-velunivo-glass] { backdrop-filter:none !important; -webkit-backdrop-filter:none !important; background-color:${p.card} !important; }
    }
    @media (prefers-reduced-motion: reduce) {
      [data-velunivo-glass] { transition: none !important; }
      [data-velunivo-motion] { animation: none !important; transition: none !important; }
      [data-velunivo-motion="button"], [data-velunivo-motion="route"] { transform: none !important; }
    }
  `}</style>;
}

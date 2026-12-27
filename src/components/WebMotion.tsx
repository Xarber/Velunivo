// SPDX-License-Identifier: AGPL-3.0-only
import {useSyncExternalStore} from 'react';
import {AccessibilityInfo} from 'react-native';
import {displayPreference} from '../core/displayPreference';

const motion = displayPreference(
  () => AccessibilityInfo.isReduceMotionEnabled(),
  update => {
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => listener.remove();
  }
);
export default function WebMotion() { return null; }
export function motionProps(_kind: string, _state?: string) { return {}; }
export function useReducedMotion() {
  return useSyncExternalStore(motion.subscribe, motion.snapshot, () => true);
}

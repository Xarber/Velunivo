// SPDX-License-Identifier: AGPL-3.0-only
import React, {useLayoutEffect, useRef} from 'react';
import {ViewProps} from 'react-native';
import Animated, {Easing, ReduceMotion, useSharedValue, useAnimatedStyle, withTiming} from 'react-native-reanimated';
import {useReducedMotion} from './WebMotion';

const easeOut = Easing.bezier(.23, 1, .32, 1);

/** Only the content moves. Changing a preference must never replay the entry. */
export default function MotionView({motionKey,...props}:ViewProps & {motionKey?:boolean}) {
  const reduced = useReducedMotion();
  const previous = useRef<boolean | undefined | null>(motionKey ?? null);
  const offset = useSharedValue(0);
  useLayoutEffect(() => {
    const changed = previous.current !== motionKey;
    previous.current = motionKey;
    if (reduced) {
      offset.set(0);
    } else if (changed) {
      offset.set(6);
      offset.set(withTiming(0, {duration:185, easing:easeOut, reduceMotion:ReduceMotion.System}));
    }
  }, [motionKey, offset, reduced]);
  const motion = useAnimatedStyle(() => ({transform:[{translateY:offset.get()}]}));
  return <Animated.View {...props} style={[props.style, motion]} />;
}

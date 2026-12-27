// SPDX-License-Identifier: AGPL-3.0-only
import React,{useState} from 'react';
import {Pressable,PressableProps} from 'react-native';
import Animated,{cubicBezier} from 'react-native-reanimated';
import {useReducedMotion} from './WebMotion';

const pressCurve=cubicBezier(.23,1,.32,1);
const AnimatedPressable=Animated.createAnimatedComponent(Pressable);

/** Resolve functional styles before passing them to Reanimated. Otherwise
 * static properties such as the Plan button's background disappear on iOS. */
export default function PressMotion({style, onPressIn, onPressOut, ...props}:PressableProps) {
  const [pressed,setPressed]=useState(false);
  const reduced=useReducedMotion();
  const down=pressed&&!props.disabled;
  return <AnimatedPressable pressRetentionOffset={16} {...props}
    onPressIn={event=>{setPressed(true);onPressIn?.(event);}}
    onPressOut={event=>{setPressed(false);onPressOut?.(event);}}
    style={[
      typeof style==='function' ? style({pressed:down}) : style,
      {
        transform:[{scale:down&&!reduced ? .97 : 1}],
        transitionProperty:'transform',
        transitionDuration:reduced ? 0 : down ? 90 : 135,
        transitionTimingFunction:pressCurve,
      }
    ]}
  />;
}

// SPDX-License-Identifier: AGPL-3.0-only
import React,{useMemo} from 'react';
import {ViewProps} from 'react-native';
import Animated,{useSharedValue,useAnimatedStyle,withSpring,ReduceMotion,cancelAnimation} from 'react-native-reanimated';
import {Gesture,GestureDetector} from 'react-native-gesture-handler';
import {scheduleOnRN} from 'react-native-worklets';
import {sheetDecision,sheetPull} from '../core/sheetGesture';
import {useReducedMotion} from './WebMotion';

export default function SwipeArea({onSwipe,...props}:ViewProps&{onSwipe(open:boolean):void}) {
  const y=useSharedValue(0),origin=useSharedValue(0),velocity=useSharedValue(0);
  const reduced=useReducedMotion();
  const pan=useMemo(()=>Gesture.Pan().activeOffsetY([-10,10]).failOffsetX([-20,20])
    .onStart(()=>{
      cancelAnimation(y);
      origin.set(y.get());
      velocity.set(0);
    })
    .onUpdate(e=>{
      y.set(reduced ? 0 : origin.get()+sheetPull(e.translationY));
      velocity.set(Math.max(-120,Math.min(120,e.velocityY*.18)));
    })
    .onEnd(e=>{
      const open=sheetDecision(e.translationX,e.translationY,e.velocityY);
      if(open!==null)scheduleOnRN(onSwipe,open);
    })
    .onFinalize(()=>{
      if(y.get()===0)return;
      y.set(reduced ? 0 : withSpring(0,{duration:290,dampingRatio:.85,velocity:velocity.get(),reduceMotion:ReduceMotion.System}));
    }),[onSwipe,reduced,y,origin,velocity]);
  const movement=useAnimatedStyle(()=>({transform:[{translateY:y.get()}]}));
  return <GestureDetector gesture={pan}><Animated.View {...props} style={[props.style,movement]}/></GestureDetector>;
}

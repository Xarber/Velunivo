// SPDX-License-Identifier: AGPL-3.0-only
import React,{createContext,useContext,useLayoutEffect,useMemo} from 'react';
import {ScrollViewProps} from 'react-native';
import {Gesture,GestureDetector} from 'react-native-gesture-handler';
import Animated,{cancelAnimation,ReduceMotion,useAnimatedScrollHandler,
  useAnimatedStyle,useSharedValue,withSpring,type SharedValue} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import {dragSheet,sheetBounds,sheetSnap,stopHeight} from '../core/sheetGesture';
import type {ExploreSheetProps} from './ExploreSheetTypes';
import {useReducedMotion} from './WebMotion';

const ScrollLink=createContext<{offset:SharedValue<number>;pan:ReturnType<typeof Gesture.Pan>}|null>(null);

// The scroll view waits just long enough to disambiguate a downward pull at
// its top. Upward swipes and a scrolled list keep normal native scrolling.
export function SheetScroll({children,...props}:ScrollViewProps) {
  const link=useContext(ScrollLink)!;
  const {offset,pan}=link;
  const handler=useAnimatedScrollHandler(e=>{offset.set(e.contentOffset.y);});
  const native=useMemo(()=>Gesture.Native().requireExternalGestureToFail(pan),[pan]);
  useLayoutEffect(()=>{offset.set(0);},[offset]);
  return <GestureDetector gesture={native}>
    <Animated.ScrollView {...props} onScroll={handler} scrollEventThrottle={16}>{children}</Animated.ScrollView>
  </GestureDetector>;
}

export default function ExploreSheet({children,style,screen,stop,target,full,preferred,minimum,grabHeight,
  allowPull,tracking,disabled,onBegin,onSettle}:ExploreSheetProps) {
  const measured=useSharedValue(0);
  const reduced=useReducedMotion();
  const live=useSharedValue(-1),lastY=useSharedValue(0),startX=useSharedValue(0),startY=useSharedValue(0);
  const moving=useSharedValue(false),offset=useSharedValue(0),body=useSharedValue(false),compact=useSharedValue(0);
  const options=useSharedValue({stop,full,preferred,minimum,grabHeight,allowPull});
  useLayoutEffect(()=>{
    options.set({stop,full,preferred,minimum,grabHeight,allowPull});
  },[options,stop,full,preferred,minimum,grabHeight,allowPull]);
  useLayoutEffect(()=>{
    compact.set(0);
    cancelAnimation(live);
    live.set(-1);
  },[screen,full,compact,live]);
  useLayoutEffect(()=>{
    if(!tracking || disabled){cancelAnimation(live);live.set(-1);}
  },[tracking,disabled,live]);

  const pan=useMemo(()=>Gesture.Pan().enabled(!disabled).manualActivation(true).maxPointers(1)
    .onTouchesDown((e,manager)=>{
      const touch=e.allTouches[0], config=options.get();
      if(!touch || e.numberOfTouches>1){manager.fail();return;}
      body.set(touch.y>config.grabHeight);
      if(body.get() && (!config.allowPull || offset.get()>1)){manager.fail();return;}
      startX.set(touch.absoluteX);startY.set(touch.absoluteY);
    })
    .onTouchesMove((e,manager)=>{
      if(moving.get())return;
      const touch=e.allTouches[0];
      if(!touch || e.numberOfTouches>1){manager.fail();return;}
      const dx=touch.absoluteX-startX.get(),dy=touch.absoluteY-startY.get();
      if(Math.abs(dx)>8 && Math.abs(dx)>=Math.abs(dy)){manager.fail();return;}
      if(body.get() && dy < -4){manager.fail();return;}
      if(Math.abs(dy)>7) manager.activate();
    })
    .onTouchesUp((_,manager)=>{if(!moving.get())manager.fail();})
    .onStart(e=>{
      moving.set(true);
      cancelAnimation(live);
      const cfg=options.get();
      const height=live.get()>=0 ? live.get() : measured.get()||cfg.minimum;
      if(cfg.stop===0 && live.get()<0)compact.set(height);
      const bounds=sheetBounds(compact.get()||cfg.minimum,cfg.preferred,cfg.full);
      lastY.set(e.absoluteY);
      live.set(dragSheet(height,e.absoluteY-startY.get(),bounds));
      scheduleOnRN(onBegin);
    })
    .onUpdate(e=>{
      const cfg=options.get(),bounds=sheetBounds(compact.get()||cfg.minimum,cfg.preferred,cfg.full);
      live.set(dragSheet(live.get(),e.absoluteY-lastY.get(),bounds));
      lastY.set(e.absoluteY);
    })
    .onFinalize((e,ok)=>{
      if(!moving.get())return;
      moving.set(false);
      if(live.get()<0)return;
      const cfg=options.get(),bounds=sheetBounds(compact.get()||cfg.minimum,cfg.preferred,cfg.full);
      const velocity=ok && Number.isFinite(e.velocityY)?e.velocityY:0;
      const next=ok?sheetSnap(live.get(),velocity,cfg.stop,bounds):cfg.stop;
      const destination=stopHeight(next,bounds);
      if(reduced || Math.abs(destination-live.get())<1) {
        live.set(destination);
        scheduleOnRN(onSettle,next);
      } else {
        live.set(withSpring(destination,{duration:310,dampingRatio:.88,overshootClamping:true,
          velocity:Math.min(1750,Math.max(-1750,-velocity)),reduceMotion:ReduceMotion.System},
          done=>{if(done)scheduleOnRN(onSettle,next);}));
      }
    }),[disabled,moving,body,offset,startX,startY,lastY,options,measured,live,compact,reduced,onBegin,onSettle]);
  // Resize only this pane on the UI thread. The map never relayouts and the
  // footer stays anchored to the bottom even at an intermediate drag height.
  const extent=useAnimatedStyle(()=>({height:live.get()<0?target??'auto':live.get()}));
  const link=useMemo(()=>({pan,offset}),[pan,offset]);
  return <ScrollLink.Provider value={link}>
    <GestureDetector gesture={pan}>
      <Animated.View testID="explore-sheet" collapsable={false}
        onLayout={tracking?undefined:e=>{
          const h=e.nativeEvent.layout.height;
          if(h>0){measured.set(h);if(stop===0)compact.set(h);}
        }} style={[style,extent]}>{children}</Animated.View>
    </GestureDetector>
  </ScrollLink.Provider>;
}

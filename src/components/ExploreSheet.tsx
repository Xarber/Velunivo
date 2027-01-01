// SPDX-License-Identifier: AGPL-3.0-only
import React,{createContext,useCallback,useContext,useImperativeHandle,useLayoutEffect,useMemo,useRef} from 'react';
import {StyleSheet,View,type ScrollView} from 'react-native';
import {Gesture,GestureDetector} from 'react-native-gesture-handler';
import Animated,{cancelAnimation,ReduceMotion,scrollTo,useAnimatedReaction,useAnimatedRef,
  useAnimatedScrollHandler,useDerivedValue,useAnimatedStyle,useSharedValue,withDecay,withSpring,
  type SharedValue} from 'react-native-reanimated';
import {scheduleOnRN,scheduleOnUI} from 'react-native-worklets';
import {dragSheet,scrollSheetBy,sheetBodyOffsets,sheetBounds,sheetCanStart,sheetEdgeProgress,sheetReleaseSpeed,
  sheetSnap,sheetTravelOffset,stopHeight,type SheetStop} from '../core/sheetGesture';
import {wheelIdleMs,wheelStop} from '../core/sheetWheel';
import type {ExploreSheetProps,SheetBodyProps,SheetScrollProps} from './ExploreSheetTypes';
import {NativePanelScroll} from './SheetGrip';
import GlassSurface from './GlassSurface';
import {usePalette} from './ui';
import {useReducedMotion} from './WebMotion';

const Pane=createContext<{
  scroll:SharedValue<number>;
  content:SharedValue<number>;
  viewport:SharedValue<number>;
  controlled:SharedValue<boolean>;
  onWheel?: (dy:number)=>void;
  pan:ReturnType<typeof Gesture.Pan>;
  restGap:number;
  offset:SharedValue<number>;
  viewportInset:number;
  travel:number;
}|null>(null);

function gestureTime(){
  'worklet';
  return performance.now();
}

// Keep callbacks already queued on the JS thread from committing an old
// gesture after rotation, a keyboard change or a switch to another screen.
function sheetCallbacks(onBegin:()=>void,onSettle:(next:SheetStop)=>void){
  let epoch=0;
  return {
    nextEpoch:()=>++epoch,
    begin:(id:number)=>{if(id===epoch)onBegin();},
    finish:(id:number,next:SheetStop)=>{if(id===epoch)onSettle(next);},
  };
}

// Keep the real scroll view for focus, accessibility, keyboard insets and
// scroll indicators. A vertical pan supplies only the list's share of travel.
export function SheetScroll({children,ref,offsetRef,onContentSizeChange,onLayout,...props}:SheetScrollProps) {
  const {scroll,content,viewport,controlled,pan}=useContext(Pane)!;
  const list=useAnimatedRef<ScrollView>();
  useImperativeHandle(ref,()=>list.current!,[list]);
  const remember=useCallback((y:number)=>{if(offsetRef)offsetRef.current=y;},[offsetRef]);
  const trackOffset=!!offsetRef;
  const observed=useSharedValue(0);
  const handler=useAnimatedScrollHandler(e=>{
    const y=Math.max(0,e.contentOffset.y);
    observed.set(y);
    if(!controlled.get())scroll.set(y);
    if(trackOffset)scheduleOnRN(remember,y);
  });
  useAnimatedReaction(()=>scroll.get(),y=>{
    if(Math.abs(observed.get()-y)>.25)scrollTo(list,0,y,false);
  });
  const native=useMemo(()=>Gesture.Native().requireExternalGestureToFail(pan),[pan]);
  useLayoutEffect(()=>()=>{
    cancelAnimation(scroll);
    scroll.set(0);content.set(0);viewport.set(0);
  },[scroll,content,viewport]);
  return <GestureDetector gesture={native}>
    <Animated.ScrollView {...props} ref={list} testID="explore-sheet-scroll" onScroll={handler} scrollEventThrottle={16}
      onContentSizeChange={(w,h)=>{content.set(h);onContentSizeChange?.(w,h);}}
      onLayout={e=>{viewport.set(e.nativeEvent.layout.height);onLayout?.(e);}}>
      {children}
    </Animated.ScrollView>
  </GestureDetector>;
}

// The clip ends at the footer, which never moves with the list. Only adjust
// the list's actual scroll viewport at rest, never on every finger sample.
export function SheetBody({children,pinned,pinnedHeight=0}:SheetBodyProps) {
  const {restGap,offset,viewportInset,travel,onWheel}=useContext(Pane)!;
  // Only the planner has a header-only compact stop. Slide its extra row
  // below the mask when the header needs that last bit of space.
  const threshold=Math.max(0,travel-pinnedHeight);
  const {spill,shift}=sheetBodyOffsets(restGap,threshold);
  const footerDelta=useDerivedValue(()=>Math.max(0,restGap+offset.get()-threshold)-spill);
  const slideFooter=useAnimatedStyle(()=>({transform:[{translateY:footerDelta.get()}]}));
  const slideBody=useAnimatedStyle(()=>({transform:[{translateY:offset.get()-footerDelta.get()}]}));
  return <Animated.View style={[s.flex,{top:spill},slideFooter]} pointerEvents="box-none">
    <View style={s.clip} pointerEvents="box-none">
      <Animated.View style={[s.flex,{top:shift},slideBody]}>
        {NativePanelScroll?
          <NativePanelScroll style={[s.flex,{marginBottom:viewportInset}]} panelScrollEnabled={!!onWheel}
            onGripScroll={e=>onWheel?.(e.nativeEvent.deltaY)}>{children}</NativePanelScroll>
          :<View style={[s.flex,{marginBottom:viewportInset}]}>{children}</View>}
      </Animated.View>
    </View>
    {pinned}
  </Animated.View>;
}

export default function ExploreSheet({children,frame,screen,stop,target,full,preferred,minimum,grabHeight,
  allowPull,tracking,disabled,onBegin,onSettle,ref}:ExploreSheetProps) {
  const p=usePalette();
  const reduced=useReducedMotion();
  const live=useSharedValue(-1),lastY=useSharedValue(0),lastMove=useSharedValue(0);
  const startX=useSharedValue(0),startY=useSharedValue(0);
  const moving=useSharedValue(false),scroll=useSharedValue(0),body=useSharedValue(false);
  const content=useSharedValue(0),viewport=useSharedValue(0);
  const coasting=useSharedValue(false),wheelStart=useSharedValue(-1);
  const controlled=useDerivedValue(()=>moving.get()||coasting.get()||wheelStart.get()>=0);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const bounds=useMemo(()=>sheetBounds(minimum,preferred,full),[minimum,preferred,full]);
  const options=useSharedValue({stop,target,bounds,grabHeight,allowPull});
  const epoch=useSharedValue(0);
  const {nextEpoch,begin,finish}=useMemo(()=>sheetCallbacks(onBegin,onSettle),[onBegin,onSettle]);
  useLayoutEffect(()=>{
    options.set({stop,target,bounds,grabHeight,allowPull});
  },[options,stop,target,bounds,grabHeight,allowPull]);
  useLayoutEffect(()=>{
    epoch.set(nextEpoch());
    moving.set(false);
    wheelStart.set(-1);
    cancelAnimation(scroll);
    cancelAnimation(live);
    live.set(-1);
    return ()=>{nextEpoch();clearTimeout(timer.current);cancelAnimation(scroll);cancelAnimation(live);};
  },[screen,full,disabled,frame.floating,epoch,moving,scroll,live,nextEpoch,wheelStart]);
  useLayoutEffect(()=>{
    if(!tracking){cancelAnimation(live);live.set(-1);}
  },[tracking,live,stop,target]);
  const settle=useCallback((next:SheetStop,speed:number)=>{
    'worklet';
    const cfg=options.get(),generation=epoch.get();
    const destination=stopHeight(next,cfg.bounds);
    if(live.get()<0)live.set(cfg.target);
    if(reduced || Math.abs(destination-live.get())<1){
      live.set(destination);
      scheduleOnRN(finish,generation,next);
      return;
    }
    live.set(withSpring(destination,{duration:300,dampingRatio:speed===0?1:.8,overshootClamping:true,
      velocity:-speed,reduceMotion:ReduceMotion.System},done=>{
      if(done)scheduleOnRN(finish,generation,next);
    }));
  },[options,live,reduced,epoch,finish]);
  useImperativeHandle(ref,()=>({snap(next){
    clearTimeout(timer.current);
    wheelStart.set(-1);
    cancelAnimation(scroll);
    if(reduced||disabled){onSettle(next);return;}
    onBegin();
    scheduleOnUI(settle,next,0);
  }}),[disabled,onBegin,onSettle,reduced,settle,wheelStart,scroll]);

  // A permission sheet may interrupt route startup just as the tab bar
  // disappears. Position resting content using the same native layout pass
  // as its footer, without waiting for an animated style to catch up.
  const restGap=Math.max(0,full-target);
  const offset=useDerivedValue(()=>sheetTravelOffset(full,restGap,live.get()));
  const gap=useDerivedValue(()=>restGap+offset.get());
  const limit=useDerivedValue(()=>Math.max(0,content.get()-viewport.get()));
  const advance=useCallback((dy:number,includeList:boolean)=>{
    'worklet';
    const cfg=options.get();
    const height=live.get()<0?cfg.target:live.get();
    const next=includeList?scrollSheetBy(height,scroll.get(),dy,cfg.bounds)
      :{height:dragSheet(height,dy,cfg.bounds),offset:scroll.get()};
    if(next.height!==height){
      if(live.get()<0)scheduleOnRN(begin,epoch.get());
      live.set(next.height);
    }
    if(next.offset!==scroll.get())scroll.set(Math.min(limit.get(),next.offset));
  },[options,live,scroll,limit,begin,epoch]);

  // Pointer devices provide deltas, not a pan end. Process them on the
  // same axis as touch, and only snap if the panel itself actually moved.
  const applyWheel=useCallback((dy:number)=>{
    'worklet';
    if(moving.get())return;
    if(wheelStart.get()<0){
      cancelAnimation(live);cancelAnimation(scroll);
      wheelStart.set(live.get()<0?options.get().target:live.get());
    }
    advance(dy,true);
  },[moving,wheelStart,live,options,scroll,advance]);
  const endWheel=useCallback(()=>{
    'worklet';
    const start=wheelStart.get();
    wheelStart.set(-1);
    if(start<0||moving.get()||live.get()<0)return;
    const cfg=options.get();
    settle(wheelStop(cfg.stop,start,live.get(),cfg.bounds),0);
  },[moving,wheelStart,live,options,settle]);
  const onWheel=useCallback((dy:number)=>{
    if(!Number.isFinite(dy)||!dy)return;
    clearTimeout(timer.current);
    scheduleOnUI(applyWheel,dy);
    timer.current=setTimeout(()=>scheduleOnUI(endWheel),wheelIdleMs);
  },[applyWheel,endWheel]);

  const pan=useMemo(()=>Gesture.Pan().enabled(!disabled).manualActivation(true).maxPointers(1)
    .onTouchesDown((e,manager)=>{
      const touch=e.allTouches[0],cfg=options.get();
      if(!touch || e.numberOfTouches>1 || touch.y<gap.get()){manager.fail();return;}
      body.set(touch.y-gap.get()>cfg.grabHeight);
      if(body.get() && (!cfg.allowPull || touch.y-gap.get()>cfg.grabHeight+viewport.get())){manager.fail();return;}
      cancelAnimation(scroll);
      startX.set(touch.absoluteX);startY.set(touch.absoluteY);
    })
    .onTouchesMove((e,manager)=>{
      if(moving.get())return;
      const touch=e.allTouches[0];
      if(!touch || e.numberOfTouches>1){manager.fail();return;}
      const intent=sheetCanStart(touch.absoluteX-startX.get(),touch.absoluteY-startY.get());
      if(intent==='scroll')manager.fail();
      else if(intent==='drag')manager.activate();
    })
    .onTouchesUp((_,manager)=>{if(!moving.get())manager.fail();})
    .onStart(e=>{
      moving.set(true);
      wheelStart.set(-1);
      cancelAnimation(live);
      lastY.set(e.absoluteY);
      lastMove.set(gestureTime());
      advance(e.absoluteY-startY.get(),body.get());
    })
    .onUpdate(e=>{
      const dy=e.absoluteY-lastY.get();
      if(dy===0)return;
      advance(dy,body.get());
      lastY.set(e.absoluteY);
      lastMove.set(gestureTime());
    })
    .onFinalize((e,ok)=>{
      if(!moving.get())return;
      moving.set(false);
      const cfg=options.get();
      const velocity=ok?sheetReleaseSpeed(e.velocityY,gestureTime()-lastMove.get()):0;
      const atTop=(live.get()<0?cfg.target:live.get())>=cfg.bounds.full;
      if(live.get()>=0){
        const next=body.get()&&atTop?2:ok?sheetSnap(live.get(),velocity,cfg.stop,cfg.bounds):cfg.stop;
        settle(next,velocity);
      }
      // Momentum belongs to the list. Only a finger still on the screen
      // can pull the sheet down past the top of its contents.
      if(body.get()&&atTop&&scroll.get()>0&&Math.abs(velocity)>80&&!reduced){
        coasting.set(true);
        scroll.set(withDecay({velocity:-velocity,clamp:[0,limit.get()],reduceMotion:ReduceMotion.System},
          ()=>{coasting.set(false);}));
      }
    }),[disabled,moving,body,scroll,viewport,gap,startX,startY,lastY,lastMove,options,live,advance,settle,
      reduced,limit,coasting,wheelStart]);

  const {width,left,screenWidth,top,bottom,insetBottom,floating}=frame;
  const edge=useDerivedValue(()=>{
    const cfg=options.get();
    return disabled||floating?0:sheetEdgeProgress(cfg.bounds.full-gap.get(),cfg.bounds);
  });
  const center=(screenWidth-width)/2-left;
  // The host can gain or lose an entire tab bar after the first layout or
  // when a ride starts. Let native layout own height and bottom exclusively.
  // An old animated frame would otherwise override the new measured frame,
  // putting the grip above the safe area or behind the pinned summary.
  const position=useAnimatedStyle(()=>({transform:[{translateX:center*edge.get()}]}));
  const lift=useAnimatedStyle(()=>({transform:[{translateY:offset.get()}]}));
  // Extend only the material into the system insets. Keep text at natural
  // size, the grabber reachable and the native toolbar unobstructed.
  const bleed=useAnimatedStyle(()=>{
    const t=edge.get();
    return {opacity:t,transform:[{translateX:-center*(1-t)},
      {translateY:gap.get()+top*(1-t)},{scaleX:t+(1-t)*width/screenWidth}]};
  });
  const shade=useAnimatedStyle(()=>{
    const cfg=options.get();
    const rise=cfg.bounds.full-gap.get()-cfg.bounds.compact;
    return {opacity:Math.max(edge.get(),Math.max(0,Math.min(.86,rise/150)))};
  });
  const viewportInset=tracking?0:restGap;
  const travel=full-minimum;
  const link=useMemo(()=>({pan,scroll,content,viewport,controlled,restGap,offset,viewportInset,travel,
    onWheel:disabled?undefined:onWheel}),[pan,scroll,content,viewport,controlled,restGap,offset,viewportInset,travel,disabled,onWheel]);
  return <Pane.Provider value={link}>
    {!floating && <Animated.View testID="explore-sheet-edges" pointerEvents={stop===2&&!tracking&&!disabled?'auto':'none'}
      style={[StyleSheet.absoluteFill,{bottom:-insetBottom,backgroundColor:p.bg},bleed]}/>}
    <GestureDetector gesture={pan}>
      <Animated.View testID="explore-sheet" collapsable={false} pointerEvents="box-none"
        style={[s.stage,{left,width,bottom,height:full},position]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,s.surface,{top:restGap,bottom:-restGap},lift]}>
          <GlassSurface style={[StyleSheet.absoluteFill,{borderRadius:26}]}/>
          <Animated.View style={[StyleSheet.absoluteFill,{backgroundColor:p.bg},shade]}/>
        </Animated.View>
        {children}
      </Animated.View>
    </GestureDetector>
  </Pane.Provider>;
}

const s=StyleSheet.create({
  flex:{flex:1,minHeight:0},
  clip:{flex:1,minHeight:0,overflow:'hidden'},
  stage:{position:'absolute',overflow:'hidden',borderBottomLeftRadius:26,borderBottomRightRadius:26},
  surface:{borderRadius:26,overflow:'hidden'},
});

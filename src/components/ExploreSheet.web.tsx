// SPDX-License-Identifier: AGPL-3.0-only
import React,{useLayoutEffect,useRef} from 'react';
import {ScrollView,ScrollViewProps,View,ViewStyle} from 'react-native';
import {dragSheet,sheetBounds,sheetSnap,stopHeight,type SheetStop} from '../core/sheetGesture';
import type {ExploreSheetProps} from './ExploreSheetTypes';
import {useReducedMotion} from './WebMotion';

export function SheetScroll(props:ScrollViewProps) {
  return <ScrollView {...props} testID="explore-sheet-scroll" style={[props.style,{overscrollBehaviorY:'contain'} as ViewStyle]}/>;
}

type Drag={id:number;x:number;y:number;at:number;height:number;speed:number;body:boolean;moved:boolean};
const property='--velunivo-drag-height';

export default function ExploreSheet(props:ExploreSheetProps) {
  const {children,style,screen,full,target,disabled,tracking}=props;
  const surface=useRef<View>(null);
  const current=useRef(props);
  const reduced=useReducedMotion();
  useLayoutEffect(()=>{current.current=props;});
  useLayoutEffect(()=>{
    const el=surface.current as unknown as HTMLElement;
    if(!tracking)el.style.removeProperty(property);
  },[tracking]);
  useLayoutEffect(()=>{
    const el=surface.current as unknown as HTMLElement;
    let drag:Drag|undefined, compact=0, motion:Animation|undefined, suppress=false;
    const bounds=()=>sheetBounds(compact||current.current.minimum,current.current.preferred,full);
    const resize=(h:number)=>el.style.setProperty(property,h+'px');
    function down(e:PointerEvent) {
      if(disabled || e.button!==0 || !e.isPrimary || drag)return;
      suppress=false;
      const rect=el.getBoundingClientRect();
      const p=current.current;
      const body=e.clientY-rect.top>p.grabHeight;
      if(body){
        const scroller=(e.target as Element).closest<HTMLElement>('[data-testid="explore-sheet-scroll"]');
        if(!p.allowPull || !scroller || scroller.scrollTop>1)return;
      }
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,height:rect.height,speed:0,body,moved:false};
    }
    function move(e:PointerEvent) {
      if(!drag || drag.id!==e.pointerId)return;
      const dy=e.clientY-drag.y,dx=e.clientX-drag.x;
      if(!drag.moved) {
        if(Math.abs(dx)>8 && Math.abs(dx)>=Math.abs(dy) || drag.body && dy< -4) {drag=undefined;return;}
        if(Math.abs(dy)<=7)return;
        const height=el.getBoundingClientRect().height;
        if(!motion && current.current.stop===0)compact=height;
        motion?.cancel();
        motion=undefined;
        drag.moved=true;
        drag.height=height;
        suppress=true;
        el.setPointerCapture?.(e.pointerId);
        current.current.onBegin();
      }
      if(e.cancelable)e.preventDefault();
      const elapsed=Math.max(8,e.timeStamp-drag.at);
      const velocity=Math.max(-2200,Math.min(2200,dy*1000/elapsed));
      drag.speed=drag.speed*velocity<0 || elapsed>100?velocity:.35*drag.speed+.65*velocity;
      drag.height=dragSheet(drag.height,dy,bounds());
      drag.y=e.clientY;
      drag.at=e.timeStamp;
      resize(drag.height);
    }
    function settle(next:SheetStop,height:number) {
      const to=stopHeight(next,bounds());
      resize(to);
      const finish=()=>{motion=undefined;current.current.onSettle(next);};
      if(reduced || !el.animate || Math.abs(height-to)<1){finish();return;}
      motion=el.animate([{height:height+'px'},{height:to+'px'}],
        {duration:235,easing:'cubic-bezier(.22,1,.36,1)'});
      motion.onfinish=finish;
    }
    function up(e:PointerEvent) {
      if(!drag || drag.id!==e.pointerId)return;
      const state=drag;
      drag=undefined;
      if(!state.moved)return;
      const speed=e.timeStamp-state.at>90?0:state.speed;
      settle(e.type==='pointerup'?sheetSnap(state.height,speed,current.current.stop,bounds()):current.current.stop,state.height);
    }
    function guard(e:MouseEvent) {
      if(suppress && e.detail!==0){e.preventDefault();e.stopPropagation();}
      suppress=false;
    }
    function leave(e:PointerEvent) {
      if(drag && !drag.moved && drag.id===e.pointerId)drag=undefined;
    }
    el.addEventListener('pointerdown',down,true);
    el.addEventListener('pointermove',move,true);
    el.addEventListener('pointerup',up,true);
    el.addEventListener('pointercancel',up,true);
    el.addEventListener('lostpointercapture',up);
    el.addEventListener('pointerleave',leave);
    el.addEventListener('click',guard,true);
    return ()=>{
      motion?.cancel();
      if(drag && el.hasPointerCapture?.(drag.id))el.releasePointerCapture(drag.id);
      el.style.removeProperty(property);
      el.removeEventListener('pointerdown',down,true);
      el.removeEventListener('pointermove',move,true);
      el.removeEventListener('pointerup',up,true);
      el.removeEventListener('pointercancel',up,true);
      el.removeEventListener('lostpointercapture',up);
      el.removeEventListener('pointerleave',leave);
      el.removeEventListener('click',guard,true);
    };
  },[screen,full,disabled,reduced]);
  const height=('var('+property+', '+(target===undefined?'auto':target+'px')+')') as ViewStyle['height'];
  return <View testID="explore-sheet" ref={surface} style={[style,{height}]}>{children}</View>;
}

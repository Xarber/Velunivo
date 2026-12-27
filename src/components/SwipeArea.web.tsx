// SPDX-License-Identifier: AGPL-3.0-only
import React, {useEffect,useRef} from 'react';
import {View, ViewProps, ViewStyle} from 'react-native';
import {sheetDecision,sheetPull} from '../core/sheetGesture';
import {useReducedMotion} from './WebMotion';

type Pointer=React.PointerEvent<HTMLElement>;
export default function SwipeArea({onSwipe,...props}:ViewProps & {onSwipe(open:boolean):void}) {
  const start=useRef<{id:number;x:number;y:number}|null>(null);
  const moved=useRef(false);
  const surface=useRef<View>(null);
  useEffect(()=>{
    // RN Web 0.21 forwards pointer props, but filters onClickCapture. Consume
    // only the compatibility click at the end of a drag, before a child can
    // start a ride. A keyboard click (detail 0) always remains available.
    const element=surface.current as unknown as HTMLElement|null;
    function guard(event:MouseEvent){
      if(moved.current && event.detail!==0){event.preventDefault();event.stopPropagation();}
      moved.current=false;
    }
    element?.addEventListener('click',guard,true);
    return ()=>element?.removeEventListener('click',guard,true);
  },[]);
  const reduced=useReducedMotion();
  function release(element:HTMLElement) {
    element.style.transition=reduced?'none':'translate 220ms cubic-bezier(.23,1,.32,1)';
    element.style.translate='';
    start.current=null;
  }
  const pointer={
    onPointerDown(e:Pointer) {
      if(e.button!==0 || !e.isPrimary)return;
      start.current={id:e.pointerId,x:e.pageX,y:e.pageY};
      moved.current=false;
    },
    onPointerMove(e:Pointer) {
      const from=start.current;
      if(!from || from.id!==e.pointerId)return;
      const dy=e.pageY-from.y,dx=e.pageX-from.x;
      if(!moved.current && Math.abs(dx)>20 && Math.abs(dx)>=Math.abs(dy)){start.current=null;return;}
      if(!moved.current && (Math.abs(dy)<=10 || Math.abs(dy)<=Math.abs(dx)))return;
      if(!moved.current){
        moved.current=true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        e.currentTarget.style.transition='none';
      }
      if(!reduced)e.currentTarget.style.translate='0 '+sheetPull(dy)+'px';
    },
    onPointerUp(e:Pointer) {
      const from=start.current;
      if(!from || from.id!==e.pointerId)return;
      const open=sheetDecision(e.pageX-from.x,e.pageY-from.y);
      release(e.currentTarget);
      if(open!==null){moved.current=true;onSwipe(open);}
    },
    onPointerCancel(e:Pointer) {release(e.currentTarget);moved.current=false;},
    onLostPointerCapture(e:Pointer){if(start.current?.id===e.pointerId)release(e.currentTarget);},
    onPointerLeave(e:Pointer) {if(!moved.current && start.current?.id===e.pointerId)start.current=null;},
  };
  // RN Web forwards DOM pointer events. Native ViewProps models a different synthetic event.
  return <View ref={surface} {...props} {...(pointer as unknown as ViewProps)} style={[props.style,{touchAction:'none',userSelect:'none'} as ViewStyle]}/>;
}

// SPDX-License-Identifier: AGPL-3.0-only
import React,{useImperativeHandle,useLayoutEffect,useRef} from 'react';
import {ScrollView,ScrollViewProps,StyleSheet,View,ViewStyle} from 'react-native';
import {dragSheet,sheetBounds,sheetCanStart,sheetEdgeProgress,sheetReleaseSpeed,
  sheetSnap,stopHeight,type SheetStop} from '../core/sheetGesture';
import type {ExploreSheetProps,SheetBodyProps} from './ExploreSheetTypes';
import {wheelDistance,wheelIdleMs,wheelStop} from '../core/sheetWheel';
import {useReducedMotion} from './WebMotion';
import {usePalette} from './ui';
import GlassSurface from './GlassSurface';

export function SheetBody({children,pinned}:SheetBodyProps) {
  return <View style={s.body}>{children}{pinned}</View>;
}
export function SheetScroll(props:ScrollViewProps) {
  return <ScrollView {...props} testID="explore-sheet-scroll" style={[props.style,{overscrollBehaviorY:'contain'} as ViewStyle]}/>;
}

type Drag={id:number;x:number;y:number;at:number;height:number;speed:number;body:boolean;moved:boolean};
const property='--velunivo-drag-height';
const edgeProperty='--velunivo-sheet-edge';
const shadeProperty='--velunivo-sheet-shade';

export default function ExploreSheet(props:ExploreSheetProps) {
  const {children,screen,full,target,disabled,tracking,frame,minimum,preferred,onSettle,ref}=props;
  const p=usePalette();
  const surface=useRef<View>(null);
  const current=useRef(props);
  const request=useRef<(stop:SheetStop)=>void>(onSettle);
  useImperativeHandle(ref,()=>({snap:stop=>request.current(stop)}),[]);
  const reduced=useReducedMotion();
  useLayoutEffect(()=>{current.current=props;});
  useLayoutEffect(()=>{
    const el=surface.current as unknown as HTMLElement;
    if(!tracking)clearOverride(el);
  },[tracking,target,props.stop]);
  useLayoutEffect(()=>{
    const el=surface.current as unknown as HTMLElement;
    let drag:Drag|undefined, live:number|undefined, animation=0, suppress=false;
    let wheel:{x:number;y:number;start:number;height:number;from:SheetStop}|undefined;
    let wheelTimer=0;
    const bounds=()=>sheetBounds(current.current.minimum,current.current.preferred,full);
    function resize(h:number) {
      live=h;
      const b=bounds();
      const edge=disabled||current.current.frame.floating?0:sheetEdgeProgress(h,b);
      el.style.setProperty(property,h+'px');
      el.style.setProperty(edgeProperty,String(edge));
      el.style.setProperty(shadeProperty,String(shadeFor(h,b.compact,edge)));
    }
    // Both input methods start on the full measured header or compact
    // summary. An open list can hand a gesture back at its boundary.
    function dragArea(e:MouseEvent) {
      if(!(e.target instanceof Element)||!el.contains(e.target))return null;
      const p=current.current;
      const inset=p.frame.floating?0:p.frame.top*sheetEdgeProgress(live??p.target,bounds());
      if(e.clientY-el.getBoundingClientRect().top<=p.grabHeight+inset)return 'header';
      return p.allowPull?e.target.closest<HTMLElement>('[data-testid="explore-sheet-scroll"]'):null;
    }
    function down(e:PointerEvent) {
      if(disabled || e.button!==0 || !e.isPrimary || drag)return;
      finishWheel();
      suppress=false;
      const area=dragArea(e);
      if(!area || (area!=='header' && area.scrollTop>1))return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,height:live??current.current.target,
        speed:0,body:area!=='header',moved:false};
    }
    function move(e:PointerEvent) {
      if(!drag || drag.id!==e.pointerId)return;
      if(e.pointerType==='mouse' && !(e.buttons&1)){blur();return;}
      const dy=e.clientY-drag.y,dx=e.clientX-drag.x;
      if(!drag.moved) {
        const intent=sheetCanStart(dx,dy,drag.body);
        if(intent==='scroll'){drag=undefined;return;}
        if(intent==='wait')return;
        cancelAnimationFrame(animation);
        drag.moved=true;
        drag.height=live??current.current.target;
        suppress=true;
        el.setPointerCapture?.(e.pointerId);
        current.current.onBegin();
      }
      if(e.cancelable)e.preventDefault();
      if(!dy)return;
      const elapsed=Math.max(8,e.timeStamp-drag.at);
      const velocity=sheetReleaseSpeed(dy*1000/elapsed,0);
      drag.speed=drag.speed*velocity<0 || elapsed>100?velocity:.35*drag.speed+.65*velocity;
      drag.height=dragSheet(drag.height,dy,bounds());
      drag.y=e.clientY;
      drag.at=e.timeStamp;
      resize(drag.height);
    }
    function settle(next:SheetStop,height:number,speed=0) {
      cancelAnimationFrame(animation);
      const to=stopHeight(next,bounds());
      const finish=()=>{
        resize(to);
        current.current.onSettle(next);
        live=undefined;
        // A reduced-motion release can be batched with the first move. If
        // React has nothing to commit, the temporary height must still go.
        if(!current.current.tracking && current.current.target===to)clearOverride(el);
      };
      if(reduced || Math.abs(height-to)<1){finish();return;}
      // Critically damped response. Resume from the displayed value and carry
      // the release velocity without overshooting into the system bars.
      const start=performance.now(),delta=height-to,omega=2*Math.PI/.24;
      const velocity=Math.sign(delta)===Math.sign(speed)?-speed:0;
      const step=(now:number)=>{
        const t=Math.max(0,now-start)/1000;
        const remaining=(delta+(velocity+omega*delta)*t)*Math.exp(-omega*t);
        if(t>=.29 || Math.abs(remaining)<.5 || delta*remaining<=0){finish();return;}
        resize(to+remaining);
        animation=requestAnimationFrame(step);
      };
      animation=requestAnimationFrame(step);
    }
    request.current=next=>{
      releaseWheel();
      if(disabled||reduced){current.current.onSettle(next);return;}
      current.current.onBegin();
      settle(next,live??current.current.target);
    };
    function releaseWheel(){
      window.clearTimeout(wheelTimer);
      window.removeEventListener('wheel',scrollSheet,true);
      wheel=undefined;
    }
    function finishWheel(){
      if(!wheel)return;
      const {from,start,height}=wheel;
      releaseWheel();
      settle(wheelStop(from,start,height,bounds()),height);
    }
    let listWheelUntil=0;
    function scrollSheet(e:WheelEvent){
      if(disabled||drag||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.defaultPrevented)return;
      const mode=e.deltaMode;
      const scrollY=wheelDistance(e.deltaX,e.deltaY,mode,full);
      if(!scrollY)return;
      // The moving sheet can leave the pointer behind. Keep ownership of
      // that stroke, then hit-test again if the pointer moves elsewhere.
      if(!wheel||Math.hypot(e.clientX-wheel.x,e.clientY-wheel.y)>12){
        const area=dragArea(e);
        if(!area){finishWheel();return;}
        if(area!=='header'){
          const remaining=scrollY<0?area.scrollTop:area.scrollHeight-area.clientHeight-area.scrollTop;
          // A list owns its entire stroke, including momentum at either
          // edge. The next stroke out of the list can move the sheet.
          if(remaining>1 || e.timeStamp<listWheelUntil){
            listWheelUntil=e.timeStamp+wheelIdleMs;
            finishWheel();
            return;
          }
        }
      }
      if(e.cancelable)e.preventDefault();
      e.stopPropagation();
      if(!wheel){
        const height=live??current.current.target;
        wheel={x:e.clientX,y:e.clientY,start:height,height,from:current.current.stop};
        cancelAnimationFrame(animation);
        current.current.onBegin();
        window.addEventListener('wheel',scrollSheet,{capture:true,passive:false});
      }
      // The browser reports a change in scroll offset. Visible content moves
      // the opposite way, and dragSheet expects that on-screen displacement.
      wheel.height=dragSheet(wheel.height,-scrollY,bounds());
      resize(wheel.height);
      window.clearTimeout(wheelTimer);
      wheelTimer=window.setTimeout(finishWheel,wheelIdleMs);
    }
    function up(e:PointerEvent) {
      if(!drag || drag.id!==e.pointerId)return;
      const state=drag;
      drag=undefined;
      if(!state.moved)return;
      const speed=e.type==='pointerup'?sheetReleaseSpeed(state.speed,e.timeStamp-state.at):0;
      const from=current.current.stop;
      settle(e.type==='pointerup'?sheetSnap(state.height,speed,from,bounds()):from,state.height,speed);
    }
    function guard(e:MouseEvent) {
      if(suppress && e.detail!==0){e.preventDefault();e.stopPropagation();}
      suppress=false;
    }
    function lost(e:PointerEvent) {
      // Touch input can transfer implicit capture from a child to this sheet.
      if(e.target===el)up(e);
    }
    function blur() {
      finishWheel();
      const state=drag;
      drag=undefined;
      if(state?.moved)settle(current.current.stop,state.height);
    }
    // A fast first movement can leave the grip before crossing the threshold.
    el.addEventListener('pointerdown',down,true);
    el.addEventListener('wheel',scrollSheet,{capture:true,passive:false});
    window.addEventListener('pointermove',move,true);
    window.addEventListener('pointerup',up,true);
    window.addEventListener('pointercancel',up,true);
    window.addEventListener('blur',blur);
    el.addEventListener('lostpointercapture',lost);
    el.addEventListener('click',guard,true);
    return ()=>{
      releaseWheel();
      el.removeEventListener('wheel',scrollSheet,true);
      cancelAnimationFrame(animation);
      if(drag && el.hasPointerCapture?.(drag.id))el.releasePointerCapture(drag.id);
      clearOverride(el);
      el.removeEventListener('pointerdown',down,true);
      window.removeEventListener('pointermove',move,true);
      window.removeEventListener('pointerup',up,true);
      window.removeEventListener('pointercancel',up,true);
      window.removeEventListener('blur',blur);
      el.removeEventListener('lostpointercapture',lost);
      el.removeEventListener('click',guard,true);
    };
  },[screen,full,disabled,reduced,frame.floating]);

  // Only compact screens fill the edges. On desktop keep the same map-side
  // column and corner radius throughout the drag, including at the top.
  const b=sheetBounds(minimum,preferred,full);
  const edge=disabled||frame.floating?0:sheetEdgeProgress(target,b);
  const q='var('+edgeProperty+', '+edge+')';
  const base='var('+property+', '+target+'px)';
  const {left,width,screenWidth,top,bottom,insetBottom}=frame;
  const extra=screenWidth-width;
  const scaled=(distance:number)=>'calc('+distance+'px * '+q+')';
  const style={
    left:'calc('+left+'px * (1 - '+q+'))',
    width:'calc('+width+'px + '+extra+'px * '+q+')',
    height:'calc('+base+' + '+(top+bottom+insetBottom)+'px * '+q+')',
    bottom:'calc('+bottom+'px - '+(bottom+insetBottom)+'px * '+q+')',
    borderRadius:'calc(26px * (1 - '+q+'))',
    // At full height the map toolbar is underneath the sheet. Reserve only
    // the normal breathing room and system inset, even in phone landscape.
    paddingTop:scaled(top),paddingBottom:scaled(Math.min(12,bottom)+insetBottom),
    paddingHorizontal:scaled(extra/2),
  } as unknown as ViewStyle;
  const shade={backgroundColor:p.bg,opacity:'var('+shadeProperty+', '+shadeFor(target,b.compact,edge)+')'} as unknown as ViewStyle;
  return <View testID="explore-sheet" ref={surface} style={[s.surface,style]}>
    <GlassSurface pointerEvents="none" style={StyleSheet.absoluteFill}/>
    <View pointerEvents="none" style={[StyleSheet.absoluteFill,shade]}/>
    {children}
  </View>;
}

function shadeFor(h:number,compact:number,edge:number){
  return Math.max(edge,Math.max(0,Math.min(.86,(h-compact)/150)));
}
function clearOverride(el:HTMLElement) {
  el.style.removeProperty(property);
  el.style.removeProperty(edgeProperty);
  el.style.removeProperty(shadeProperty);
}
const s=StyleSheet.create({
  surface:{position:'absolute',overflow:'hidden',boxShadow:'0 8px 32px #00000030'},
  body:{flex:1,minHeight:0,overflow:'hidden'},
});

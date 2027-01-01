// SPDX-License-Identifier: AGPL-3.0-only
import React,{createContext,useContext,useImperativeHandle,useLayoutEffect,useRef} from 'react';
import {ScrollView,StyleSheet,View,ViewStyle} from 'react-native';
import {dragSheet,scrollSheetBy,sheetBounds,sheetCanStart,sheetEdgeProgress,sheetReleaseSpeed,
  sheetSnap,stopHeight,type SheetStop} from '../core/sheetGesture';
import type {ExploreSheetProps,SheetBodyProps,SheetScrollProps} from './ExploreSheetTypes';
import {wheelDistance,wheelIdleMs,wheelStop} from '../core/sheetWheel';
import {useReducedMotion} from './WebMotion';
import {usePalette} from './ui';
import GlassSurface from './GlassSurface';

export function SheetBody({children,pinned}:SheetBodyProps) {
  return <View style={s.body}>{children}{pinned}</View>;
}
const CoordinateScroll=createContext(false);
export function SheetScroll({offsetRef,...props}:SheetScrollProps) {
  const coordinated=useContext(CoordinateScroll);
  return <ScrollView {...props} testID="explore-sheet-scroll"
    onScroll={offsetRef?e=>{offsetRef.current=e.nativeEvent.contentOffset.y;}:undefined}
    style={[props.style,{overscrollBehaviorY:'contain',overflowAnchor:'none',
      touchAction:coordinated?'pan-x pinch-zoom':'auto'} as ViewStyle]}/>;
}

type Travel={height:number;offset:number;resizing:boolean};
type Drag=Travel & {id:number;x:number;y:number;at:number;speed:number;body:boolean;moved:boolean};
const scrollSelector='[data-testid="explore-sheet-scroll"]';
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
    let wheel:(Travel & {x:number;y:number;start:number;from:SheetStop})|undefined;
    let wheelTimer=0;
    let momentum=0,afterMount=0;
    const bounds=()=>sheetBounds(current.current.minimum,current.current.preferred,full);
    function resize(h:number) {
      live=h;
      const b=bounds();
      const edge=disabled||current.current.frame.floating?0:sheetEdgeProgress(h,b);
      el.style.setProperty(property,h+'px');
      el.style.setProperty(edgeProperty,String(edge));
      el.style.setProperty(shadeProperty,String(shadeFor(h,b.compact,edge)));
    }
    const list=()=>el.querySelector<HTMLElement>(scrollSelector);
    // Keep fractional travel between events. Some browsers round scrollTop
    // to whole pixels, especially with a high-resolution trackpad.
    function setOffset(state:Travel,view:HTMLElement){
      state.offset=Math.min(state.offset,Math.max(0,view.scrollHeight-view.clientHeight));
      view.scrollTop=state.offset;
    }
    function travel(state:Travel,dy:number,includeList:boolean){
      const b=bounds();
      const next=includeList?scrollSheetBy(state.height,state.offset,dy,b)
        :{height:dragSheet(state.height,dy,b),offset:state.offset};
      if(next.height!==state.height||(!state.resizing&&live!==undefined)){
        if(!state.resizing){
          state.resizing=true;
          cancelAnimationFrame(animation);
          current.current.onBegin();
        }
        state.height=next.height;
        resize(next.height);
      }
      if(next.offset===state.offset)return;
      state.offset=next.offset;
      const view=list();
      if(view)setOffset(state,view);
      else if(state.offset>0){
        // A page-sized wheel event can cross both stops in one frame,
        // before React has mounted the compact panel's list.
        cancelAnimationFrame(afterMount);
        afterMount=requestAnimationFrame(()=>{
          const mounted=list();
          if(mounted && state===wheel)setOffset(state,mounted);
        });
      }
    }
    function coast(state:Drag,speed:number){
      if(reduced||Math.abs(speed)<80)return;
      let prev=performance.now();
      const step=(now:number)=>{
        const view=list();
        if(!view)return;
        const dt=Math.max(0,(now-prev)/1000);
        prev=now;
        const nextSpeed=speed*Math.exp(-5*dt);
        state.offset=Math.max(0,state.offset+(nextSpeed-speed)/5);
        speed=nextSpeed;
        setOffset(state,view);
        // Only a deliberate continued pull can lower the sheet.
        if(Math.abs(speed)>12&&state.offset>0&&state.offset<view.scrollHeight-view.clientHeight)
          momentum=requestAnimationFrame(step);
      };
      momentum=requestAnimationFrame(step);
    }
    // The pinned footer remains independent. The header is directly
    // draggable, while a scroll over either region follows the same order.
    function dragArea(e:MouseEvent) {
      if(!(e.target instanceof Element)||!el.contains(e.target))return null;
      const p=current.current;
      const inset=p.frame.floating?0:p.frame.top*sheetEdgeProgress(live??p.target,bounds());
      if(e.clientY-el.getBoundingClientRect().top<=p.grabHeight+inset)return 'header';
      return p.allowPull?e.target.closest<HTMLElement>(scrollSelector):null;
    }
    function down(e:PointerEvent) {
      cancelAnimationFrame(momentum);
      if(disabled || e.button!==0 || !e.isPrimary || drag)return;
      finishWheel();
      suppress=false;
      const area=dragArea(e);
      if(!area)return;
      // The replay scrubber sits in the draggable header. Keep the entire
      // pointer sequence on its range input, even on a diagonal seek.
      if(e.target instanceof Element && e.target.closest('input[type="range"]'))return;
      if(area!=='header'){
        if(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable=true],[aria-orientation=vertical]'))return;
        if(e.pointerType==='mouse'&&e.clientX>=area.getBoundingClientRect().left+area.clientWidth)return;
      }
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,height:live??current.current.target,
        offset:area==='header'?0:area.scrollTop,resizing:false,speed:0,body:area!=='header',moved:false};
    }
    function move(e:PointerEvent) {
      if(!drag || drag.id!==e.pointerId)return;
      if(e.pointerType==='mouse' && !(e.buttons&1)){blur();return;}
      const dy=e.clientY-drag.y,dx=e.clientX-drag.x;
      if(!drag.moved) {
        const intent=sheetCanStart(dx,dy);
        if(intent==='scroll'){drag=undefined;return;}
        if(intent==='wait')return;
        drag.moved=true;
        drag.height=live??current.current.target;
        suppress=true;
        el.setPointerCapture?.(e.pointerId);
      }
      if(e.cancelable)e.preventDefault();
      if(!dy)return;
      const elapsed=Math.max(8,e.timeStamp-drag.at);
      const velocity=sheetReleaseSpeed(dy*1000/elapsed,0);
      drag.speed=drag.speed*velocity<0 || elapsed>100?velocity:.35*drag.speed+.65*velocity;
      travel(drag,dy,drag.body);
      drag.y=e.clientY;
      drag.at=e.timeStamp;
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
      cancelAnimationFrame(momentum);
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
      const {from,start,height,resizing}=wheel;
      releaseWheel();
      if(resizing)settle(wheelStop(from,start,height,bounds()),height);
    }
    function scrollSheet(e:WheelEvent){
      if(disabled||drag||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.defaultPrevented)return;
      const mode=e.deltaMode;
      const scrollY=wheelDistance(e.deltaX,e.deltaY,mode,full);
      if(!scrollY)return;
      // The moving sheet can leave the pointer behind. Keep ownership of
      // that stroke, then hit-test again if the pointer moves elsewhere.
      if(!wheel||Math.hypot(e.clientX-wheel.x,e.clientY-wheel.y)>12){
        if(!dragArea(e)){finishWheel();return;}
      }
      cancelAnimationFrame(momentum);
      if(e.cancelable)e.preventDefault();
      e.stopPropagation();
      if(!wheel){
        const height=live??current.current.target;
        wheel={x:e.clientX,y:e.clientY,start:height,height,from:current.current.stop,
          offset:list()?.scrollTop??0,resizing:false};
        window.addEventListener('wheel',scrollSheet,{capture:true,passive:false});
      }
      // The browser reports a change in scroll offset. Visible content moves
      // the opposite way. Convert once, before splitting the distance.
      travel(wheel,-scrollY,true);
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
      const b=bounds();
      if(state.resizing){
        const next=state.body&&state.height>=b.full?2:e.type==='pointerup'?sheetSnap(state.height,speed,from,b):from;
        settle(next,state.height,speed);
      }
      if(state.body&&state.height>=b.full&&state.offset>0&&e.pointerType==='touch')coast(state,speed);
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
      cancelAnimationFrame(momentum);
      finishWheel();
      const state=drag;
      drag=undefined;
      if(state?.resizing)settle(current.current.stop,state.height);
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
      cancelAnimationFrame(momentum);
      cancelAnimationFrame(afterMount);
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
    <CoordinateScroll.Provider value={!disabled&&props.allowPull}>{children}</CoordinateScroll.Provider>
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

// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Pressable,View} from 'react-native';
import {helpPlacement} from '../core/helpPlacement';
import {t} from '../i18n/core';
import InformationCard,{infoLabel,type Information} from './InformationCard';
import MotionView from './MotionView';
import {usePalette} from './ui';
import {motionProps} from './WebMotion';

type Panel={pinned:boolean;position:ReturnType<typeof helpPlacement>};

/** Hover previews never take focus. An explicit press pins the panel for
 * reading and scrolling independently of the pointer or surrounding sheet. */
export default function InfoButton({title='More information',children}:Information){
  const p=usePalette();
  const [panel,setPanel]=useState<Panel|null>(null);
  const trigger=useRef<View>(null),popup=useRef<HTMLDivElement>(null);
  const hover=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const close=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  function cancel(){
    clearTimeout(hover.current);
    clearTimeout(close.current);
  }
  useEffect(()=>cancel,[]);
  function open(pinned:boolean){
    cancel();
    const rect=(trigger.current as unknown as HTMLElement|null)?.getBoundingClientRect();
    if(!rect)return;
    const position=helpPlacement(rect,document.documentElement.clientWidth,window.innerHeight);
    setPanel({pinned,position});
  }
  function leave(){
    cancel();
    close.current=setTimeout(()=>setPanel(value=>value?.pinned?value:null),150);
  }
  const closePanel=useCallback(()=>{
    cancel();
    setPanel(null);
    trigger.current?.focus();
  },[]);
  const pinned=panel?.pinned;
  useLayoutEffect(()=>{
    if(pinned===undefined)return;
    if(pinned)popup.current?.focus({preventScroll:true});
    const inside=(event:Event)=>event.target instanceof Node&&popup.current?.contains(event.target);
    const dismiss=()=>setPanel(null);
    const outside=(event:Event)=>{
      if(!inside(event)&&!(event.target instanceof Node&&(trigger.current as unknown as HTMLElement|null)?.contains(event.target)))dismiss();
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape')return;
      event.preventDefault();
      event.stopPropagation();
      if(pinned)closePanel();else dismiss();
    };
    // Focusing a trigger can enqueue a scroll event that arrives *after*
    // opening. Keep an explicit request anchored while its button is visible.
    let frame:number|undefined;
    const reposition=()=>{
      if(!pinned){dismiss();return;}
      if(frame!==undefined)return;
      frame=requestAnimationFrame(()=>{
        frame=undefined;
        const rect=(trigger.current as unknown as HTMLElement|null)?.getBoundingClientRect();
        const width=document.documentElement.clientWidth,height=window.innerHeight;
        if(!rect||rect.bottom<=0||rect.top>=height||rect.right<=0||rect.left>=width){
          dismiss();
          return;
        }
        const position=helpPlacement(rect,width,height);
        setPanel(value=>value?.pinned?{pinned:true,position}:value);
      });
    };
    const scroll=(event:Event)=>{if(!inside(event))reposition();};
    window.addEventListener('keydown',escape,true);
    window.addEventListener('pointerdown',outside,true);
    window.addEventListener('focusin',outside,true);
    window.addEventListener('resize',reposition);
    window.addEventListener('scroll',scroll,true);
    return ()=>{
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('pointerdown',outside,true);
      window.removeEventListener('focusin',outside,true);
      window.removeEventListener('resize',reposition);
      if(frame!==undefined)cancelAnimationFrame(frame);
      window.removeEventListener('scroll',scroll,true);
    };
  },[pinned,closePanel]);

  return <>
    <Pressable ref={trigger} {...motionProps('button')} accessibilityRole="button"
      accessibilityLabel={infoLabel(title)} aria-expanded={!!panel} aria-haspopup="dialog"
      onPress={()=>{if(panel?.pinned)closePanel();else open(true);}}
      onHoverIn={()=>{cancel();if(!panel)hover.current=setTimeout(()=>open(false),1000);}}
      onHoverOut={leave} style={{alignSelf:'flex-start',minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}}>
      <Ionicons aria-hidden name="information-circle-outline" size={22} color={p.muted}/>
    </Pressable>
    {panel&&createPortal(<div ref={popup} tabIndex={-1} role="dialog" aria-label={t(title)}
      onPointerEnter={cancel} onPointerLeave={leave} onPointerDown={()=>{if(!panel.pinned)open(true);}}
      style={{position:'fixed',zIndex:100000,outline:'none',...panel.position}}>
      <MotionView>
        <InformationCard title={title} maxHeight={Math.min(panel.position.maxHeight,520)}
          onClose={closePanel}>{children}</InformationCard>
      </MotionView>
    </div>,document.body)}
  </>;
}

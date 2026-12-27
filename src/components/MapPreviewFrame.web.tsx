// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useRef,useState} from 'react';
import {useIsFocused} from 'expo-router';
import type {PreviewProps} from './MapPreviewFrame';
import {usePalette} from './ui';

// Scrollable cards used to reserve an entire WebGL map even on hidden tabs.
// Keep space for each preview and prepare it just before it enters the view.
export default function MapPreviewFrame({height,label,children}:PreviewProps){
  const focused=useIsFocused();
  const p=usePalette();
  const element=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(()=>typeof IntersectionObserver==='undefined');
  useEffect(()=>{
    const target=element.current;
    if(!target||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(events=>{
      const latest=events.at(-1);
      if(latest)setVisible(latest.isIntersecting);
    },{rootMargin:'120px 24px'});
    observer.observe(target);
    return ()=>observer.disconnect();
  },[]);
  return <div ref={element} role="group" aria-label={label}
    style={{height,display:'flex',position:'relative',overflow:'hidden',borderRadius:15,backgroundColor:p.line,pointerEvents:'none'}}>
    {focused && visible && children}
  </div>;
}

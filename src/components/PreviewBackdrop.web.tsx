// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React, {memo,useEffect,useRef,useState} from 'react';
import {previewCamera} from '../core/previewGeometry';
import {t} from '../i18n/core';
import type {PreviewProps} from './PreviewPath';
import {useReducedMotion} from './WebMotion';
import {usePalette} from './ui';

export default memo(function PreviewBackdrop({width,height,shape,satellite}: PreviewProps) {
  const p = usePalette();
  const reduced = useReducedMotion();
  const surface = useRef<HTMLCanvasElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const [shown,setShown] = useState(false);
  useEffect(() => {
    const canvas = surface.current, credits = links.current;
    const camera = previewCamera(shape,width,height);
    if (!canvas || !credits || !camera) return;
    let pending = 0, visible = false, done = false;
    let cancel: (() => void) | undefined;
    function stop() {
      visible = false;
      window.clearTimeout(pending);
      cancel?.();
      cancel = undefined;
    }
    function start() {
      if (!canvas || !credits || !camera || done || visible) return;
      visible = true;
      pending = window.setTimeout(async () => {
        try {
          const {requestThumbnail} = await import('./MapSurface.web');
          if (!visible || cancel || done) return;
          cancel = requestThumbnail({
            width,height,center:camera.center,zoom:camera.zoom,satellite,dark:p.dark,canvas,credits,
            resolved: available => {
              done = available;
              setShown(available);
            },
          });
        } catch { /* The route outline still works if the web map chunk is unavailable. */ }
      },65);
    }
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(events => {
      const row = events.at(-1);
      if (row?.isIntersecting && row.intersectionRatio >= 0.02) start();
      else stop();
    }, {threshold:[0,0.02]}) : undefined;
    if (observer) observer.observe(canvas);
    else start();
    function online() {
      if (visible && !done) { stop(); start(); }
    }
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('online',online);
      observer?.disconnect();
      stop();
      setShown(false);
      canvas.width = canvas.height = 0;
      credits.replaceChildren();
    };
  },[width,height,shape,satellite,p.dark]);
  return <>
    <canvas aria-hidden ref={surface} className="velunivo-thumbnail"
      style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',opacity:shown?1:0,
        transition:reduced?'none':'opacity 140ms ease-out'}} />
    <details style={{display:shown?'block':'none',position:'absolute',top:0,right:0,zIndex:2,
      maxWidth:'100%',pointerEvents:'auto',fontSize:12,color:p.text}}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }}>
      <summary aria-label={t('Map credits')} title={t('Map credits')}
        style={{listStyle:'none',width:44,height:44,cursor:'pointer',display:'flex',marginInlineStart:'auto',
          alignItems:'center',justifyContent:'center'}}>
        <span style={{display:'flex',alignItems:'center',justifyContent:'center',width:24,height:24,
          background:p.card,borderRadius:12,boxShadow:'0 1px 5px #0003'}}>
          <Ionicons aria-hidden name="information-circle" size={18} color={p.text}/>
        </span>
      </summary>
      <div ref={links} style={{padding:8,lineHeight:1.55,borderRadius:10,background:p.card,
        maxHeight:height-48,boxSizing:'border-box',overflowY:'auto',overflowWrap:'anywhere'}}/>
    </details>
  </>;
});

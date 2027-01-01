// SPDX-License-Identifier: AGPL-3.0-only
import React,{useState} from 'react';
import {replayTime} from '../core/playback';
import {t} from '../i18n/core';
import {usePalette} from './ui';
import type {SliderProps} from './ReplaySlider';

/** Keep pointer drags local until release. A keyboard or assistive seek commits immediately. */
export default function ReplaySlider({elapsed,duration,start,seek}:SliderProps) {
  const p=usePalette(),[drag,setDrag]=useState<number|null>(null);
  const position=drag??Math.round(elapsed);
  function finish(el:HTMLInputElement){
    if(drag===null)return;
    setDrag(null);
    seek(el.valueAsNumber);
  }
  // The range's thumb already captures a drag. Explicit pointer capture
  // on the input interrupts WebKit's own thumb tracking after pointerdown.
  return <input type="range" min={0} max={Math.max(1,duration)} value={position} step={1} disabled={duration<=0}
    aria-label={t('Replay timeline')} aria-valuetext={replayTime(position)+' / '+replayTime(duration)}
    style={{width:'100%',height:44,margin:0,accentColor:p.accent,cursor:duration?'pointer':'default',touchAction:'none'}}
    onPointerDown={()=>{start();setDrag(position);}}
    onChange={e=>{if(drag!==null)setDrag(e.currentTarget.valueAsNumber);else seek(e.currentTarget.valueAsNumber);}}
    onPointerUp={e=>finish(e.currentTarget)} onPointerCancel={()=>setDrag(null)} onBlur={e=>finish(e.currentTarget)}
    onKeyDown={e=>{
      const offset:Record<string,number>={ArrowLeft:-5000,ArrowRight:5000,ArrowDown:-5000,ArrowUp:5000,PageDown:-30000,PageUp:30000};
      const next=e.key==='Home'?0:e.key==='End'?duration:elapsed+offset[e.key];
      if(!Number.isFinite(next))return;
      e.preventDefault();
      start();
      seek(Math.min(duration,Math.max(0,next)));
    }}/>;
}

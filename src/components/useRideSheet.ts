// SPDX-License-Identifier: AGPL-3.0-only
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {sheetBounds,sheetCommand,sheetHeaderHeight,stopHeight,type SheetStop} from '../core/sheetGesture';
import type {SheetHandle} from './ExploreSheetTypes';

// Keep the last settled stop for the duration of a drag. In particular,
// mounting the scrollable list must not change the pinned footer mid-pull.
export function useRideSheet(initial:SheetStop){
  const [stop,setStop]=useState(initial);
  const [headerHeight,updateHeader]=useState(72);
  const setHeaderHeight=useCallback((measured:number)=>{
    updateHeader(previous=>sheetHeaderHeight(previous,measured));
  },[]);
  const [tracking,setTracking]=useState(false);
  const ref=useRef<SheetHandle>(null);
  const onBegin=useCallback(()=>setTracking(true),[]);
  const reset=useCallback(()=>setTracking(false),[]);
  const onSettle=useCallback((next:SheetStop)=>{
    setStop(next);
    setTracking(false);
  },[]);
  const setPanelOpen=useCallback((open:boolean)=>onSettle(open?1:0),[onSettle]);
  return {ref,stop,tracking,onBegin,onSettle,reset,setPanelOpen,headerHeight,setHeaderHeight,
    panelOpen:stop!==0,expandedPanel:stop!==0||tracking};
}

export function useRideSheetStops(
  controller:ReturnType<typeof useRideSheet>,
  {minimum,preferred,full,screen,disabled,floating,override}:{
    minimum:number;preferred:number;full:number;screen:string;disabled:boolean;floating:boolean;override?:number;
  },
){
  const {ref,stop,tracking,onBegin,onSettle,reset}=controller;
  const bounds=sheetBounds(minimum,preferred,full);
  const twoStops=bounds.middle===bounds.full;
  const visibleStop=twoStops&&stop===1?2:stop;
  const snapSheet=useCallback((next:SheetStop)=>{
    ref.current?.snap(sheetCommand(next,visibleStop,twoStops));
  },[visibleStop,twoStops,ref]);
  const target=override??stopHeight(stop,bounds);
  // A new task, keyboard or rotation takes ownership of its own frame.
  useLayoutEffect(()=>reset,[screen,full,disabled,floating,reset]);
  const props={ref,screen,stop:visibleStop,tracking,target,preferred,minimum,full,disabled,onBegin,onSettle};
  return {visibleStop,snapSheet,target,props,twoStops};
}

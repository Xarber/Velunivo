// SPDX-License-Identifier: AGPL-3.0-only
import {useCallback,useEffect,useState} from 'react';
import {useIsFocused} from 'expo-router';
import {initialTransport, transport, type PlaybackEvent} from '../core/playback';
import {useForeground} from './useForeground';

export function useReplayClock(duration:number) {
  const focused=useIsFocused(),foreground=useForeground();
  const active=focused&&foreground;
  const [state,setState]=useState(initialTransport);
  const send=useCallback((event:PlaybackEvent)=>{
    setState(current=>transport(current,event,duration));
  },[duration]);
  const playing=active&&state.playing&&state.elapsed<duration;
  // Latch the stopped state before rendering media. An inactive screen
  // cannot leave an interval or resume audio on the next foreground event.
  if(state.playing&&!playing)setState(transport(state,{type:'pause'},duration));
  useEffect(()=>{
    if(!playing)return;
    let previous=performance.now();
    const timer=setInterval(()=>{
      const now=performance.now();
      send({type:'tick',ms:now-previous});
      previous=now;
    },200);
    return ()=>clearInterval(timer);
  },[playing,send,state.rate]);
  return {...state,duration,playing,send,focused,active};
}
export type ReplayClock=ReturnType<typeof useReplayClock>;

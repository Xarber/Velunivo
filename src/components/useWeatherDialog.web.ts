// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,type RefObject} from 'react';
import type {View} from 'react-native';

// The weather panel stays in the map's view tree for live backdrop sampling.
// Keep keyboard focus inside it just as the old portalled dialog did.
export function useWeatherDialog(open:boolean,dialog:RefObject<View|null>,close:(keyboard?:boolean)=>void){
  useEffect(()=>{
    const root=dialog.current as unknown as HTMLElement|null;
    if(!open || !root)return;
    const previous=document.activeElement;
    const focusable=()=>Array.from(root.querySelectorAll<HTMLElement>(
      'button:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])'
    )).filter(item=>!item.matches('[aria-disabled="true"],:disabled') && item.getClientRects().length);
    focusable()[0]?.focus({preventScroll:true});
    function keyboard(event:KeyboardEvent){
      if(event.key==='Escape'){
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }else if(event.key==='Tab'){
        const targets=focusable();
        const active=targets.indexOf(document.activeElement as HTMLElement);
        if(active===-1 || (event.shiftKey?active===0:active===targets.length-1)){
          event.preventDefault();
          targets[event.shiftKey?targets.length-1:0]?.focus({preventScroll:true});
        }
      }
    }
    document.addEventListener('keydown',keyboard,true);
    return ()=>{
      document.removeEventListener('keydown',keyboard,true);
      if(previous instanceof HTMLElement && previous.isConnected)previous.focus({preventScroll:true});
    };
  },[open,dialog,close]);
}

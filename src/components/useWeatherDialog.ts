// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,type RefObject} from 'react';
import {AccessibilityInfo,BackHandler,type View} from 'react-native';

export function useWeatherDialog(open:boolean,dialog:RefObject<View|null>,close:()=>void){
  useEffect(()=>{
    if(!open)return;
    const frame=requestAnimationFrame(()=>{
      if(dialog.current)AccessibilityInfo.sendAccessibilityEvent(dialog.current,'focus');
    });
    const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{close();return true;});
    return ()=>{cancelAnimationFrame(frame);subscription.remove();};
  },[open,dialog,close]);
}

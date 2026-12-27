// SPDX-License-Identifier: AGPL-3.0-only
import type React from 'react';
import {Platform,type PressableProps} from 'react-native';

/** Both charts navigate the original samples in time order. */
export function chartAdjustments(label:string,text:string,current:number,last:number,
  step:(delta:number)=>void,select:(position:number)=>void):Partial<PressableProps>{
  const web=Platform.OS==='web'?{
    tabIndex:0 as const,'aria-valuemin':1,'aria-valuemax':last+1,'aria-valuenow':current+1,
    'aria-valuetext':text,
    onKeyDown:(event:React.KeyboardEvent)=>{
      if(event.metaKey||event.ctrlKey||event.altKey)return;
      switch(event.key){
        case 'ArrowRight':case 'ArrowUp':step(1);break;
        case 'ArrowLeft':case 'ArrowDown':step(-1);break;
        case 'Home':select(0);break;
        case 'End':select(last);break;
        default:return;
      }
      event.preventDefault();
      event.stopPropagation();
    },
  }:{};
  return {...web,accessible:true,accessibilityRole:'adjustable',accessibilityLabel:label,
    accessibilityValue:{min:1,max:last+1,now:current+1,text},
    accessibilityActions:[{name:'increment'},{name:'decrement'}],
    onAccessibilityAction:({nativeEvent})=>step(nativeEvent.actionName==='increment'?1:-1),
  };
}

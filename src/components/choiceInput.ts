// SPDX-License-Identifier: AGPL-3.0-only
import {Platform} from 'react-native';
import type {KeyboardEvent} from 'react';

// RN Web accepts explicit aria attributes. Keep native accessibilityState
// intact and let the browser tab into a group at its selection or first available alternative.
export function choiceInput(checked:boolean|undefined,disabled=false,tabStop=checked) {
  if(Platform.OS!=='web'||checked===undefined)return {};
  return {'aria-checked':checked,tabIndex:tabStop&&!disabled?0 as const:-1 as const,
    onKeyDown:disabled?undefined:chooseWithKeyboard};
}
function chooseWithKeyboard(event:KeyboardEvent<HTMLElement>) {
  if(event.altKey||event.metaKey||event.ctrlKey||event.defaultPrevented)return;
  const {key,currentTarget}=event;
  if(key===' '){
    event.preventDefault();
    if(!event.repeat)currentTarget.click();
    return;
  }
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(key))return;
  const group=currentTarget.closest('[role="radiogroup"]');
  if(!group)return;
  const choices=Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])'));
  const index=choices.indexOf(currentTarget);
  if(index<0)return;
  const backwards=key==='ArrowLeft'||key==='ArrowUp';
  const next=key==='Home'?0:key==='End'?choices.length-1:
    (index+(backwards?-1:1)+choices.length)%choices.length;
  event.preventDefault();
  choices[next].focus();
  if(next!==index)choices[next].click();
}

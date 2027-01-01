// SPDX-License-Identifier: AGPL-3.0-only
import {useCallback,useRef,useState} from 'react';
import {Platform} from 'react-native';
import {blankName,editName,nameInput,replaceName} from '../core/libraryName';

/** In iOS the keyboard owns live edits. Mirroring each character back into
 * the native field can overwrite a later keystroke during a list update. */
export function useLibraryName(){
  const [draft,setDraft]=useState(blankName);
  const active=useRef(false);
  const ios=Platform.OS==='ios';
  const replace=useCallback((text:string)=>{
    active.current=false;
    setDraft(current=>replaceName(current,text));
  },[]);
  const suggest=useCallback((text:string,onlyIfEmpty=true)=>{
    // A delayed geocoder response must not remount a focused editor.
    if(!active.current)setDraft(current=>replaceName(current,text,onlyIfEmpty));
  },[]);
  return {
    text:draft.text,
    key:ios?draft.revision:0,
    input:{
      ...nameInput(draft,ios),
      autoCorrect:false,
      onFocus:()=>{active.current=true;},
      onBlur:()=>{active.current=false;},
      onChangeText:(text:string)=>setDraft(current=>editName(current,text)),
    },
    replace,suggest,
  };
}

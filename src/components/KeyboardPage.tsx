// SPDX-License-Identifier: AGPL-3.0-only
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Keyboard,KeyboardAvoidingView,Platform,Pressable,ScrollView,View,type KeyboardEvent,type ScrollViewProps} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Text from './LocalizedText';
import {usePalette} from './ui';
import {useReducedMotion} from './WebMotion';
import {t} from '../i18n/core';

export const formOwnsKeyboard = Platform.OS === 'ios';
type Children={children:React.ReactNode};

// React Native tracks the focused input and the actual overlap of this scroll
// view with the keyboard. Never apply the inset to the navigator as well.
export const phoneForm:ScrollViewProps=formOwnsKeyboard?{
  automaticallyAdjustKeyboardInsets:true,
  keyboardShouldPersistTaps:'handled',
  keyboardDismissMode:'interactive',
}:{};

export default function KeyboardPage({children}:Children){
  const p=usePalette();
  if(Platform.OS!=='web')return <View style={{flex:1,backgroundColor:p.bg}}>{children}</View>;
  return <KeyboardBoundary>{children}</KeyboardBoundary>;
}

// On Android the IME can overlay the window or the OS can resize it first.
// Measure the usable page, excluding the tabs and safe areas. Applying the
// entire keyboard height would count those insets twice on a short screen.
export function formKeyboardInset(top:number,height:number,keyboardY?:number){
  if(!keyboardY || keyboardY<=0 || height<=0)return 0;
  const overlap=top+height-keyboardY;
  return overlap>0 ? Math.min(Math.max(0,height-48),Math.ceil(overlap)+6) : 0;
}

export function FormViewport({children}:Children){
  if(Platform.OS!=='android')return <>{children}</>;
  return <AndroidFormViewport>{children}</AndroidFormViewport>;
}

function AndroidFormViewport({children}:Children){
  const host=useRef<View>(null);
  const [inset,setInset]=useState(0);
  const update=useCallback(()=>{
    const view=host.current;
    if(!Keyboard.isVisible()){setInset(0);return;}
    view?.measureInWindow((_x,y,_width,height)=>{
      if(host.current===view)setInset(formKeyboardInset(y,height,Keyboard.metrics()?.screenY));
    });
  },[]);
  useEffect(()=>{
    const show=Keyboard.addListener('keyboardDidShow',update);
    const hide=Keyboard.addListener('keyboardDidHide',update);
    return ()=>{show.remove();hide.remove();};
  },[update]);
  // Keep the outside frame fixed. Only shrink the native scrolling viewport
  // so Android can bring the focused descendant into view after resizing.
  return <View style={{flex:1}} ref={host} collapsable={false} onLayout={update}>
    <View style={{flex:1,marginBottom:inset}}>{children}</View>
  </View>;
}

function KeyboardBoundary({children}:Children){
  const p=usePalette(),[open,setOpen]=useState(false);
  useEffect(()=>{
    const show=Keyboard.addListener('keyboardDidShow',()=>setOpen(true));
    const hide=Keyboard.addListener('keyboardDidHide',()=>setOpen(false));
    return ()=>{show.remove();hide.remove();};
  },[]);
  return <KeyboardAvoidingView style={{flex:1,backgroundColor:p.bg}}>
    {children}
    {open && <View style={{backgroundColor:p.card,paddingHorizontal:16,paddingVertical:6,alignItems:'flex-end'}}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Done')} onPress={Keyboard.dismiss}
        style={{minHeight:36,flexDirection:'row',gap:6,alignItems:'center'}}>
        <Ionicons name="chevron-down" size={18} color={p.accent}/>
        <Text style={{color:p.accent,fontWeight:'700'}}>Done</Text>
      </Pressable>
    </View>}
  </KeyboardAvoidingView>;
}

// The planner owns the visible area above the keyboard. Other sheets keep
// their automatic scroll insets. Never apply either to the tab navigator.
export function usePanelKeyboard(enabled:boolean,available:number,top:number,bottom=12,fitToFrame=false){
  const [frameY,setFrameY]=useState<number | null>(null);
  const reduced=useReducedMotion();
  const observe=enabled && (formOwnsKeyboard || (Platform.OS==='android' && fitToFrame));
  useEffect(()=>{
    if(!observe)return;
    const change=(visible:boolean,event?:KeyboardEvent,animate=true)=>{
      if(event && animate && !reduced)Keyboard.scheduleLayoutAnimation(event);
      const y=event?.endCoordinates?.screenY ?? Keyboard.metrics()?.screenY;
      setFrameY(visible ? fitToFrame && y !== undefined && y > 0 ? y : Infinity : null);
    };
    const sync=(event?:KeyboardEvent)=>change(Keyboard.isVisible(),event,false);
    const subscriptions=[
      Keyboard.addListener('keyboardDidShow',sync),
      Keyboard.addListener('keyboardDidHide',sync),
    ];
    if(formOwnsKeyboard){
      subscriptions.push(Keyboard.addListener('keyboardWillShow',event=>change(true,event)),
        Keyboard.addListener('keyboardWillHide',event=>change(false,event)));
    }
    if(fitToFrame && formOwnsKeyboard){
      // Rotation and keyboard changes don't always emit another show event.
      subscriptions.push(Keyboard.addListener('keyboardDidChangeFrame',sync));
    }
    sync();
    return ()=>subscriptions.forEach(subscription=>subscription.remove());
  },[observe,reduced,fitToFrame]);
  if(!observe || frameY===null)return undefined;
  const offset=fitToFrame?Math.max(bottom,available-frameY+8):bottom;
  return {height:Math.max(0,available-top-offset-8),bottom:offset};
}

// Android may have already panned the editor by keyboardDidShow. For a direct
// trip the departure and destination always belong at the top after dismissal.
// For a long stop list preserve the previous reading position instead.
export function plannerReturnOffset(before:number|null,pointCount:number){
  if(before===null)return null;
  return Platform.OS==='android' && pointCount===2 ? 0 : Math.max(0,before);
}

// Make room for a row of suggestions when possible, without jumping when
// the user is already looking at the active field.
export function pointScrollTarget(offset:number,top:number,height:number,y:number,fieldHeight:number,revealResult=false){
  if(height<=0 || fieldHeight<=0)return offset;
  const relative=y-top;
  if(relative<0)return Math.max(0,offset+relative-6);
  const room=Math.min(revealResult?78:56,Math.max(0,height-fieldHeight-8));
  if(relative+fieldHeight+(revealResult?room:0)>height-4){
    return Math.max(0,offset+relative+fieldHeight+room+4-height);
  }
  return offset;
}

// Android can pan the old content before the new keyboard layout is applied.
// In the map selector the name is the first row during input. Saved Places
// needs the OS pan during editing, since its name follows a larger heading.
// Restore the header on dismissal unless the user scrolled elsewhere.
export function useAndroidNameViewport(reset:()=>void,form:'map'|'places'|undefined){
  const restore=useRef(false);
  if(Platform.OS!=='android'||!form)return {};
  return {
    onLayout:()=>{
      const editing=Keyboard.isVisible();
      if(editing?form==='map':restore.current)reset();
      restore.current=editing;
    },
    onScrollBeginDrag:()=>{restore.current=false;},
  };
}

// The selector already fits the native keyboard frame. A second automatic
// inset would scroll its heading offscreen as the keyboard slides in.
export function MapNameForm({children}:Children){
  const scroller=useRef<ScrollView>(null);
  const viewport=useAndroidNameViewport(()=>scroller.current?.scrollTo({y:0,animated:false}),'map');
  return <ScrollView ref={scroller} {...viewport} automaticallyAdjustKeyboardInsets={false} keyboardDismissMode={phoneForm.keyboardDismissMode}
    keyboardShouldPersistTaps="handled" style={{flex:1,minHeight:0,minWidth:0}}
    contentContainerStyle={{gap:12,paddingBottom:4}}>
    {children}
  </ScrollView>;
}

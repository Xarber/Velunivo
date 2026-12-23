// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useRef,useSyncExternalStore} from 'react';
import {SHOW_WEB_LANDING,WEB_ENTRY_KEY,webEntryTarget,recoverWebEntry,validWebEntryMessage} from '../core/webEntry';
import {readPreviousWebEntry} from '../services/webAsyncStorage';
import {t} from '../i18n/core';
import {installPwa, pwaState, startPwa, subscribePwa} from '../services/pwa.web';
type Entry={showLanding:boolean;appMounted:boolean};
let entry:Entry|null=null;
const listeners=new Set<()=>void>();
const subscribe=(notify:()=>void)=>{listeners.add(notify);return()=>{listeners.delete(notify);};};
function snapshot(){
 if(!entry&&typeof window!=='undefined'){
  let stored:string|null=null;
  try{stored=window.localStorage.getItem(WEB_ENTRY_KEY);}catch{/* Storage may be blocked. */}
  const target=webEntryTarget(window.location.pathname,window.location.search,stored);
  entry={showLanding:target==='landing',appMounted:target==='app'};
 }
 return entry;
}
function update(next:Entry){entry=next;for(const notify of listeners)notify();}
function rememberOpen(){try{window.localStorage.setItem(WEB_ENTRY_KEY,'true');}catch{/* Still works for this session. */}}
// The root owns the browser install prompt. Only the same-origin landing
// frame can request it, using a user gesture inside that frame.
function announceInstall(frame: HTMLIFrameElement | null, failed = false) {
  const { installed, prompt } = pwaState();
  frame?.contentWindow?.postMessage({
    type: 'velunivo:install-status', installed, available: !!prompt && !failed, failed,
  }, window.location.origin);
}
/** The landing document keeps Explore mounted, but hides it from the rider. */
export function useAppVisible(){
 const current=useSyncExternalStore(subscribe,snapshot,()=>null);
 return !!current?.appMounted && !current.showLanding;
}
export default function WebEntryGate({children}:{children:React.ReactNode}){
 const frame=useRef<HTMLIFrameElement>(null),state=useSyncExternalStore(subscribe,snapshot,()=>null);
 useEffect(()=>{
  if(!state||state.appMounted||state.showLanding)return;
  let active=true;
  void recoverWebEntry(readPreviousWebEntry).then(opened=>{
   if(active&&entry===state)update({showLanding:!opened,appMounted:opened});
  });
  return()=>{active=false;};
 },[state]);
 useEffect(()=>{
  if(state?.appMounted){rememberOpen();const url=new URL(window.location.href);if(url.searchParams.has('landing')||url.searchParams.has('openApp')){url.searchParams.delete('landing');url.searchParams.delete('openApp');window.history.replaceState(window.history.state,'',url);}}
 },[state?.appMounted]);
 useEffect(()=>{
  startPwa();
  const unsubscribe = subscribePwa(() => announceInstall(frame.current));
  const show=()=>update({showLanding:true,appMounted:snapshot()?.appMounted??false});
  const receive=(event:MessageEvent)=>{
   if (event.data === 'velunivo:install' && event.origin === window.location.origin &&
       frame.current && event.source === frame.current.contentWindow && navigator.userActivation?.isActive !== false) {
     void installPwa().catch(() => announceInstall(frame.current, true));
     return;
   }
   if(validWebEntryMessage(event,window.location.origin,frame.current?.contentWindow)){rememberOpen();update({showLanding:false,appMounted:true});}};
  window.addEventListener(SHOW_WEB_LANDING,show);window.addEventListener('message',receive);
  return()=>{unsubscribe();window.removeEventListener(SHOW_WEB_LANDING,show);window.removeEventListener('message',receive);};
 },[]);
 return <>{state?.appMounted&&<div inert={state.showLanding} aria-hidden={state.showLanding} style={{position:'absolute',inset:0,display:'flex',flexDirection:'column'}}>{children}</div>}{state?.showLanding&&<iframe ref={frame} onLoad={() => announceInstall(frame.current)} title={t('About Velunivo')} src="/about.html?embedded=1" style={{position:'fixed',inset:0,width:'100%',height:'100%',border:0,zIndex:2147483647,background:'#101b21'}}/>}</>;
}

// SPDX-License-Identifier: AGPL-3.0-only
import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {SHOW_WEB_LANDING, webEntryTarget, recoverWebEntry} from '../core/webEntry';
import {readPreviousWebEntry} from '../services/webEntryMarker';
import {t} from '../i18n/core';
import {loadLanguage} from '../i18n/react';
import {APP_READY, bindLandingFrame, readEntryMarker, rememberOpen} from '../services/landingFrame.web';
import {startPwa} from '../services/pwa.web';
type Entry = {showLanding: boolean; appMounted: boolean};
let entry: Entry | null = null;
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};
function snapshot() {
  if (!entry && typeof window !== 'undefined') {
    const target = webEntryTarget(window.location.pathname, window.location.search, readEntryMarker());
    entry = {showLanding: target === 'landing', appMounted: target === 'app'};
  }
  return entry;
}
function update(next: Entry) {
  entry = next;
  for (const notify of listeners) notify();
}
/** The landing document keeps Explore mounted, but hides it from the rider. */
export function useAppVisible() {
  const current = useSyncExternalStore(subscribe, snapshot, () => null);
  return !!current?.appMounted && !current.showLanding;
}
export default function WebEntryGate({children}: {children: React.ReactNode}) {
  const frame = useRef<HTMLIFrameElement>(null),
    state = useSyncExternalStore(subscribe, snapshot, () => null);
  const [languageReady,setLanguageReady]=useState(false);
  useEffect(()=>{
    // Recover the chosen catalog before the first app screen. An unavailable
    // asset or storage lock must never block access to the app.
    if(!state?.appMounted)return;
    let active=true;
    const finish=()=>{if(active)setLanguageReady(true);};
    const limit=setTimeout(finish,450);
    void loadLanguage().then(finish,finish).finally(()=>clearTimeout(limit));
    return ()=>{active=false;clearTimeout(limit);};
  },[state?.appMounted]);
  useEffect(() => {
    if (!state || state.appMounted || state.showLanding) return;
    let active = true;
    void recoverWebEntry(readPreviousWebEntry).then((opened) => {
      if (active && entry === state) update({showLanding: !opened, appMounted: opened});
    });
    return () => {
      active = false;
    };
  }, [state]);
  useEffect(() => {
    if (state?.appMounted) {
      rememberOpen();
      const url = new URL(window.location.href);
      if (url.searchParams.has('landing') || url.searchParams.has('openApp')) {
        url.searchParams.delete('landing');
        url.searchParams.delete('openApp');
        window.history.replaceState(window.history.state, '', url);
      }
    }
  }, [state?.appMounted]);
  useEffect(() => {
    if(state?.appMounted&&!languageReady)return;
    if(state)window.dispatchEvent(new Event(APP_READY));
  },[state,languageReady]);
  useEffect(() => {
    const show = () => update({showLanding: true, appMounted: snapshot()?.appMounted ?? false});
    window.addEventListener(SHOW_WEB_LANDING, show);
    startPwa();
    return () => window.removeEventListener(SHOW_WEB_LANDING, show);
  }, []);
  useEffect(() => {
    if (!state?.showLanding || !frame.current) return;
    return bindLandingFrame(frame.current, () => {
      rememberOpen();
      update({showLanding: false, appMounted: true});
    });
  }, [state?.showLanding]);
  return (
    <>
      {state?.appMounted && languageReady && (
        <div
          inert={state.showLanding}
          aria-hidden={state.showLanding}
          style={{position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column'}}
        >
          {children}
        </div>
      )}
      {state?.showLanding && (
        <iframe
          ref={frame}
          title={t('About Velunivo')}
          src="/about.html?embedded=1"
          style={{
            position: 'fixed',
            inset: 0,
            width: '100%',
            height: '100%',
            border: 0,
            zIndex: 2147483647,
            background: '#101b21',
          }}
        />
      )}
    </>
  );
}

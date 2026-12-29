// SPDX-License-Identifier: AGPL-3.0-only
// Inlined into exported HTML by build-pwa.mjs. No Expo, React, map, database
// migration or account initialization is needed to read the public site.
import {webEntryTarget, recoverWebEntry} from '../core/webEntry';
import {readPreviousWebEntry} from './webEntryMarker';
import {startPwa} from './pwa.web';
import {APP_READY, bindLandingFrame, readEntryMarker, rememberOpen} from './landingFrame.web';

declare const __VELUNIVO_MAP_CHUNK__:string;
declare const __VELUNIVO_LANGUAGE_CHUNKS__:Record<string,string>;
function preloadScript(path:string) {
  const link=document.createElement('link');
  link.rel='preload';
  link.as='script';
  link.href=path;
  document.head.appendChild(link);
}
const scripts = document.querySelector<HTMLTemplateElement>('#velunivo-entry')!;
let starting = false;
function start(frame?: HTMLIFrameElement) {
  if (starting) return;
  starting = true;
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  status.className = 'launch-status';
  status.textContent = 'Opening Velunivo…';
  const delay = setTimeout(() => document.body.appendChild(status), frame ? 0 : 450);
  const failed = () => {
    clearTimeout(delay);
    clearTimeout(limit);
    const retry = document.createElement('a');
    retry.href = location.href;
    retry.textContent = 'Try again';
    status.replaceChildren('Velunivo couldn’t start. ', retry);
    document.body.appendChild(status);
  };
  const limit = setTimeout(failed, 25000);
  window.addEventListener(
    APP_READY,
    () => {
      clearTimeout(delay);
      clearTimeout(limit);
      frame?.remove();
      status.remove();
    },
    {once: true}
  );
  for (const source of scripts.content.querySelectorAll('script[src]')) {
    const script = document.createElement('script');
    for (const attribute of source.attributes) script.setAttribute(attribute.name, attribute.value);
    script.async = false;
    script.onerror = failed;
    document.body.appendChild(script);
  }
  scripts.remove();
  // Start the fetch alongside React on the Explore tab. Other tabs do not
  // have to download, parse or initialize the renderer to become usable.
  if (__VELUNIVO_MAP_CHUNK__ && ['/', '/index.html'].includes(location.pathname)) {
    preloadScript(__VELUNIVO_MAP_CHUNK__);
  }
  // The chosen language in the database always wins. The device locale is
  // only an early download hint while the app itself is still in transit.
  if(typeof navigator!=='undefined'&&typeof navigator.language==='string'){
    const code=navigator.language.toLowerCase().split(/[-_]/)[0];
    const hint=__VELUNIVO_LANGUAGE_CHUNKS__[code];
    if(typeof hint==='string')preloadScript(hint);
  }
}

function landing() {
  const frame = document.createElement('iframe');
  frame.id = 'velunivo-landing';
  frame.title = 'About Velunivo';
  frame.src = '/about.html?embedded=1';
  document.body.appendChild(frame);
  const unbind = bindLandingFrame(frame, () => {
    unbind();
    rememberOpen();
    const url = new URL(location.href);
    url.searchParams.delete('landing');
    url.searchParams.set('openApp', '1');
    history.replaceState(history.state, '', url);
    start(frame);
  });
  // An unavailable installation API must never block the Open App action.
  try {
    startPwa();
  } catch {
    /* Installation is optional. */
  }
}

async function route() {
  const target = webEntryTarget(location.pathname, location.search, readEntryMarker());
  if (target === 'app') return start();
  if (target === 'recover' && (await recoverWebEntry(readPreviousWebEntry))) {
    rememberOpen();
    return start();
  }
  landing();
}
void route().catch(() => start());

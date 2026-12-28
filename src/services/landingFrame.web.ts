// SPDX-License-Identifier: AGPL-3.0-only
import {validWebEntryMessage, WEB_ENTRY_KEY} from '../core/webEntry';
import {installPwa, pwaState, subscribePwa} from './pwa.web';

export function rememberOpen() {
  try {
    localStorage.setItem(WEB_ENTRY_KEY, 'true');
  } catch {
    /* Opening still works in this tab. */
  }
}

export function readEntryMarker() {
  try {
    return localStorage.getItem(WEB_ENTRY_KEY);
  } catch {
    return null;
  }
}

/** Only an explicit request from this same-origin document may act on the
 * install prompt or the entry marker. Shared by first visit and logo reopen. */
export function bindLandingFrame(frame: HTMLIFrameElement, open: () => void) {
  const announce = (failed = false) => {
    const {installed, prompt} = pwaState();
    frame.contentWindow?.postMessage(
      {type: 'velunivo:install-status', installed, available: !!prompt && !failed, failed},
      location.origin
    );
  };
  const refresh = () => announce();
  const receive = (event: MessageEvent) => {
    if (validWebEntryMessage(event, location.origin, frame.contentWindow)) {
      open();
      return;
    }
    if (
      event.data === 'velunivo:install' &&
      event.origin === location.origin &&
      frame.contentWindow &&
      event.source === frame.contentWindow &&
      navigator.userActivation?.isActive !== false
    ) {
      void installPwa().catch(() => announce(true));
    }
  };
  const unsubscribe = subscribePwa(refresh);
  frame.addEventListener('load', refresh);
  window.addEventListener('message', receive);
  refresh();
  return () => {
    unsubscribe();
    window.removeEventListener('message', receive);
    frame.removeEventListener('load', refresh);
  };
}

export const APP_READY = 'velunivo:entry-ready';

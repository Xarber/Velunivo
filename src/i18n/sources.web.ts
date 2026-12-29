// SPDX-License-Identifier: AGPL-3.0-only
import {localeResource} from './localeResource';

// Keep the imports literal for Metro and for the offline shell's script list.
// No locale file is required for English, the source language.
export const {prepare,available,source}=localeResource({
  it:async()=>(await import('./it')).createItalian(),
  es:async()=>(await import('./es.json')).default,
  de:async()=>(await import('./de.json')).default,
  pt:async()=>(await import('./pt.json')).default,
  fr:async()=>(await import('./fr.json')).default,
});

// SPDX-License-Identifier: AGPL-3.0-only
// Native apps, headless background work and CLI tools keep synchronous,
// fully offline lookups. Locale files are evaluated on demand.
import {createItalian} from './it';
import type {Locale} from './localeResource';
const dictionaries: Record<Locale, () => Record<string, string>> = {
  it: createItalian,
  es: () => require('./es.json'),
  fr: () => require('./fr.json'),
  de: () => require('./de.json'),
  pt: () => require('./pt.json'),
};

export const source=(language:Locale)=>dictionaries[language]();
export function available(_language:Locale){return true;}
export function prepare(_language:Locale):Promise<void>|undefined{return;}

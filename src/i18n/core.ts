// SPDX-License-Identifier: AGPL-3.0-only
import {catalog} from './catalog';
import {available,prepare} from './sources';
export const languages = ['en', 'it', 'es', 'fr', 'de', 'pt'] as const;
export const languageNames = {
  en: 'English',
  it: 'Italiano',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  pt: 'Português',
};
export const localeTags = {en: 'en-US', it: 'it-IT', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR'};
export type Language = (typeof languages)[number];
export type LanguageChoice = Language | 'system';
let choice: LanguageChoice = 'system';
const listeners = new Set<() => void>();
export function resolveLanguage(value: LanguageChoice, system?: string | null): Language {
  const requested =
    value === 'system'
      ? typeof system === 'string'
        ? system.trim().toLowerCase().split(/[-_]/)[0]
        : 'en'
      : value;
  return languages.includes(requested as Language) ? (requested as Language) : 'en';
}
let deviceLocaleReader: (() => string | undefined) | undefined;
/** The React entry installs the native locale source; pure core/server callers need no native module. */
// A tap can render hundreds of labels. Resolve the system language once,
// and invalidate it on foreground or languagechange in the root layout.
let systemChoice: Language | undefined;
export function setDeviceLocaleReader(reader: typeof deviceLocaleReader) {
  deviceLocaleReader = reader;
  systemChoice = undefined;
}
export function systemLanguage(): string {
  try {
    const locale = deviceLocaleReader?.();
    if (typeof locale === 'string' && locale.trim()) return locale;
  } catch {
    /* Continue through safe fallbacks when the native module is unavailable. */
  }
  try {
    const locale = typeof navigator !== 'undefined' ? navigator.language : undefined;
    if (typeof locale === 'string' && locale.trim()) return locale;
  } catch {
    /* Some native runtimes expose an incomplete navigator shim. */
  }
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    if (typeof locale === 'string' && locale.trim()) return locale;
  } catch {
    /* Locale/Intl can be unavailable during startup. */
  }
  return 'en';
}
export function getLanguageChoice() {
  return choice;
}
let previous: Language = 'en';
let activation=0;
let loading:'ready'|'loading'|'failed'='ready';
export const languageStatus=()=>loading;
export function getLanguage():Language {
  const language=requestedLanguage();
  return language==='en'||available(language)?language:previous;
}
function requestedLanguage(): Language {
  if (choice !== 'system') return choice;
  return (systemChoice ??= resolveLanguage('system', systemLanguage()));
}
export function languageTag() {
  return localeTags[getLanguage()];
}
export function setLanguageChoice(value: LanguageChoice) {
  choice = value;
  return notifySystemLanguage();
}
function changed(){
  for (const fn of listeners) fn();
}
export function notifySystemLanguage() {
  systemChoice = undefined;
  const id=++activation;
  const language=requestedLanguage();
  const task=language==='en'?undefined:prepare(language);
  if(!task){
    previous=language;
    loading='ready';
    changed();
    return;
  }
  loading='loading';
  changed();
  return task.then(()=>{
    if(id!==activation)return;
    previous=language;
    loading='ready';
    changed();
  },()=>{
    if(id!==activation)return;
    loading='failed';
    changed();
  });
}
export function subscribeLanguage(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
/** Exact UI messages and separated dashboard fragments. Unknown/user text passes through. */
export function translate(text: string, language: Language = getLanguage()): string {
  if (language === 'en') return text;
  const messages=catalog(language);
  if(!messages)return text;
  const {dictionary,templates}=messages;
  const key = text.trim(),
    value = dictionary[key];
  if (value) return text.replace(key, value);
  for (const [source, target] of templates) {
    if (!key.startsWith(source.prefix)) continue;
    const match = source.regex.exec(key);
    if (match && !match.slice(1).some((value) => / · |\.\s+[A-Za-z]/.test(value))) {
      let result = target;
      source.names.forEach((name, i) => {
        result = result.replaceAll('{' + name + '}', translate(match[i + 1], language));
      });
      return text.replace(key, result);
    }
  }

  if (/\.\s+[A-Za-z]/.test(text))
    return text
      .split(/(?<=\.)(\s+)/)
      .map((part) => (part.trim() ? translate(part, language) : part))
      .join('');
  if (text.includes(' · '))
    return text
      .split(' · ')
      .map((part) => translate(part, language))
      .join(' · ');
  return text;
}
export const t = translate;
export function countText(message: string, count: number) {
  return t(message).replace('{count}', String(count));
}

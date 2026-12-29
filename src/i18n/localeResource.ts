// SPDX-License-Identifier: AGPL-3.0-only
import type {Language} from './core';
export type Locale=Exclude<Language,'en'>;
export type Messages=Record<string,string>;

/** One in-flight request per supported locale. A failed transfer must be
 * retryable, and must never install an empty catalog over a working one. */
export function localeResource(load:Record<Locale,()=>Promise<Messages>>,timeout=7000){
  const values=new Map<Locale,Messages>();
  const pending=new Map<Locale,Promise<void>>();
  function prepare(language:Locale):Promise<void>|undefined{
    if(values.has(language))return;
    const existing=pending.get(language);
    if(existing)return existing;
    let timer:ReturnType<typeof setTimeout>;
    const task=Promise.race([
      Promise.resolve().then(load[language]),
      new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>reject(new Error('Language load timed out')),timeout);
      }),
    ]).then(messages=>{
      if(!messages||typeof messages!=='object'||Array.isArray(messages)||!Object.keys(messages).length||
        Object.values(messages).some(item=>typeof item!=='string'))throw new Error('Language unavailable');
      values.set(language,messages);
    }).finally(()=>{clearTimeout(timer);pending.delete(language);});
    pending.set(language,task);
    return task;
  }
  return {prepare,available:(language:Locale)=>values.has(language),source:(language:Locale)=>values.get(language)};
}

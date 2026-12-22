// SPDX-License-Identifier: AGPL-3.0-only
export const WEB_ENTRY_KEY='velunivo-web-opened-v1';
export const SHOW_WEB_LANDING='velunivo:show-landing';
export const OPEN_WEB_APP='velunivo:open-web-app';
/** Only ordinary home visits get the introduction. Never intercept application/deep links. */
export function shouldShowWebLanding(pathname:string,search:string,opened:boolean){
 if(pathname!=='/'&&pathname!=='/index.html')return false;
 const query=new URLSearchParams(search);
 if(query.get('openApp')==='1')return false;
 if(query.get('landing')==='1')return true;
 if([...query.keys()].some(key=>key!=='source'&&key!=='landing'&&!key.startsWith('utm_')))return false;
 return !opened;
}
export function validWebEntryMessage(event:{origin:string;source:unknown;data:unknown},origin:string,frame:unknown){return !!frame&&event.origin===origin&&event.source===frame&&event.data===OPEN_WEB_APP;}

/** A previous web adapter moved the local entry marker into IndexedDB. Only
 * ordinary visits with no decision yet need the one-key compatibility read. */
export function webEntryTarget(pathname:string, search:string, stored:string|null) {
 if(!shouldShowWebLanding(pathname,search,stored==='true'))return 'app';
 if(stored!==null||shouldShowWebLanding(pathname,search,true))return 'landing';
 return 'recover';
}

/** A blocked database must never trap a new visitor on a blank page. */
export async function recoverWebEntry(read:()=>Promise<string|null>,timeoutMs=600) {
 let timer: ReturnType<typeof setTimeout> | undefined;
 try{
  return await Promise.race([
   read().then(value=>value==='true'),
   new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs);}),
  ]);
 }catch{return false;}
 finally{clearTimeout(timer);}
}

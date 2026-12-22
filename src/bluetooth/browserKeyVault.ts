// SPDX-License-Identifier: AGPL-3.0-only
// Web only. A copy of the app data database must not contain usable scooter
// credentials. Same-origin code can still ask Web Crypto to decrypt data.
const store='wrapping';
const keyId='associations';
const algorithm={name:'AES-GCM',length:256};
const context=()=>new TextEncoder().encode('velunivo:browser-ble:v2');
const prefix='v2.';

async function localKey(){
  if(!globalThis.isSecureContext||!globalThis.crypto?.subtle||!globalThis.indexedDB)throw new Error('403');
  // Generate before opening the transaction. IndexedDB auto-commits when it
  // has no remaining requests. A read/write transaction serializes first use
  // across tabs without replacing another tab's key.
  const generated=await crypto.subtle.generateKey(algorithm,false,['encrypt','decrypt']);
  return new Promise<CryptoKey>((resolve,reject)=>{
    const req=indexedDB.open('velunivo-radio-keys',1);
    req.onupgradeneeded=()=>req.result.createObjectStore(store);
    req.onerror=()=>reject(new Error('Key storage unavailable'));
    req.onsuccess=()=>{
      const db=req.result;
      try{
        const t=db.transaction(store,'readwrite'),keys=t.objectStore(store);
        let key:CryptoKey;
        const get=keys.get(keyId);
        get.onsuccess=()=>{
          key=get.result??generated;
          if(!get.result)keys.add(key,keyId);
        };
        t.onabort=()=>reject(new Error('Cannot store local key'));
        t.oncomplete=()=>resolve(key);
      }catch(error){reject(error);}
      finally{db.close();}
    };
  });
}
let cached:Promise<CryptoKey>|undefined;
function wrapping(){
  return cached??=localKey().catch(error=>{cached=undefined;throw error;});
}
export async function browserKeyAvailable(){
  try{return (await wrapping()).extractable===false;}catch{return false;}
}
export function browserVault(getKey:()=>Promise<CryptoKey>=wrapping){
  return {
    sealed:(value:string)=>value.startsWith(prefix),
    async protect(plain:string){
      const key=await getKey(),iv=crypto.getRandomValues(new Uint8Array(12));
      const data=new TextEncoder().encode(plain);
      const cipher=new Uint8Array(await crypto.subtle.encrypt({name:algorithm.name,iv,additionalData:context()},key,data));
      let packed=String.fromCharCode(...iv);
      for(let start=0;start<cipher.length;start+=8192)packed+=String.fromCharCode(...cipher.subarray(start,start+8192));
      return prefix+btoa(packed);
    },
    async recover(value:string){
      if(!value.startsWith(prefix))throw new Error('Unsupported credential format');
      const bytes=Uint8Array.from(atob(value.slice(prefix.length)),v=>v.charCodeAt(0));
      const decoded=await crypto.subtle.decrypt({name:algorithm.name,iv:bytes.slice(0,12),additionalData:context()},
        await getKey(),bytes.slice(12));
      return new TextDecoder().decode(decoded);
    },
  };
}

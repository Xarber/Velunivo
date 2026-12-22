// SPDX-License-Identifier: AGPL-3.0-only
import {gzipSync} from 'fflate';
import type {RideTransport} from './rideIndexSync';

export type RideSyncStage='checking'|'preparing'|'uploading'|'downloading'|'retrying'|'finishing';
type TransferOptions={
  stage?:(stage:RideSyncStage)=>void;
  wait?:(ms:number)=>Promise<void>;
};

function retryDelay(error:unknown,attempt:number){
  if(!(error instanceof Error)||attempt>=2)return;
  const network=error.name==='AbortError'||error.name==='TimeoutError'||
    (error instanceof TypeError&&/network request failed|failed to fetch|fetch failed|load failed/i.test(error.message));
  if(!network&&!['408','429','500','502','503','504'].includes(error.message))return;
  const retryAfter=(error as Error&{retryAfter?:string|null}).retryAfter;
  const advised=retryAfter?( /^\d+$/.test(retryAfter)?Number(retryAfter)*1000:Date.parse(retryAfter)-Date.now() ):0;
  // Do not ignore a long backoff or hold a foreground transfer indefinitely.
  if(advised>30000)return;
  const delay=(error.message==='429'?2500:600)*2**attempt;
  return Math.max(delay,Number.isFinite(advised)?advised:0);
}

/** Retry reads and content-addressed PUTs only. A lost commit response must
 * be reconciled against the remote revision on the next sync. */
export function rideTransport(binding:string,active:()=>Promise<void>,
  accountRequest:(path:string,init?:RequestInit)=>Promise<Response>,options:TransferOptions={}):RideTransport{
  const path='archive/recorded-rides/';
  const wait=options.wait??(ms=>new Promise<void>(resolve=>setTimeout(resolve,ms)));
  async function request<T>(suffix:string,stage:RideSyncStage,parse:(r:Response)=>Promise<T>,init?:RequestInit){
    for(let attempt=0;;attempt++){
      // Every attempt must pass local consent, active ride and server binding checks.
      await active();
      options.stage?.(stage);
      try{
        const response=await accountRequest(path+suffix,{...init,headers:{'X-Sync-Binding':binding,...init?.headers}});
        return await parse(response);
      }catch(error){
        const delay=init?.method==='PUT'&&suffix==='index'?undefined:retryDelay(error,attempt);
        if(delay===undefined)throw error;
        options.stage?.('retrying');
        await wait(delay);
      }
    }
  }
  return {
    read:()=>request('index','checking',r=>r.json()),
    blocks:()=>request('blocks','checking',r=>r.json()),
    get:hash=>request('blocks/'+hash,'downloading',async r=>new Uint8Array(await r.arrayBuffer())),
    async put(hash,bytes){
      const body=gzipSync(bytes,{level:1,mtime:0});
      // This is a gzip file. A Content-Encoding request header on binary
      // payloads is stripped on Android and can be reprocessed by iOS.
      await request('blocks/'+hash,'uploading',async()=>{},{
        method:'PUT',body:body.slice().buffer,headers:{'Content-Type':'application/gzip'},
      });
    },
    write:(index,revision)=>request('index','finishing',r=>r.json(),{
      method:'PUT',body:JSON.stringify(index),
      headers:{'Content-Type':'application/json','If-Match':'"'+revision+'"'},
    }),
  };
}

// SPDX-License-Identifier: AGPL-3.0-only
import {gzipSync} from 'fflate';
import type {RideTransport} from './rideIndexSync';

/** The account broker inflates a bounded block and checks its content address.
 * Normal fetch content decoding also handles gzip responses on mobile and web. */
export function rideTransport(binding:string,active:()=>Promise<void>,
  accountRequest:(path:string,init?:RequestInit)=>Promise<Response>):RideTransport{
  const path='archive/recorded-rides/';
  const request=async(suffix:string,init?:RequestInit)=>{
    await active();
    return accountRequest(path+suffix,{...init,headers:{'X-Sync-Binding':binding,...init?.headers}});
  };
  return {
    async read(){return (await request('index')).json();},
    async blocks(){return (await request('blocks')).json();},
    async get(hash){return new Uint8Array(await (await request('blocks/'+hash)).arrayBuffer());},
    async put(hash,bytes){
      const body=gzipSync(bytes,{level:1,mtime:0});
      await request('blocks/'+hash,{method:'PUT',body:body.slice().buffer,
        headers:{'Content-Type':'application/octet-stream','Content-Encoding':'gzip'}});
    },
    async write(index,revision){
      return (await request('index',{method:'PUT',body:JSON.stringify(index),
        headers:{'Content-Type':'application/json','If-Match':'"'+revision+'"'}})).json();
    },
  };
}

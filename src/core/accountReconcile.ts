// SPDX-License-Identifier: AGPL-3.0-only
/** Provider revision 0 means create only. A 409 during a multipart read means
 * the pointer changed, so retry the entire read/merge/write transaction. */
export function syncConflict(error:unknown) {
  return error instanceof Error && (error.message==='409'||error.message==='412');
}

export async function retryAccountConflict<T>(
  run:(attempt:number)=>Promise<T>,
  wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)),
):Promise<T>{
  for(let attempt=0;;attempt++){
    try {return await run(attempt);}
    catch(error){
      if(attempt>=3||!syncConflict(error))throw error;
      await wait(100*2**attempt+Math.round(Math.random()*80));
    }
  }
}

export type Revisioned<T>={revision:number;data:T};
export function validRevision(value:unknown):value is number{
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<=999_999_999_999;
}

export type Reconciliation<T>={
  allowed:()=>Promise<boolean>;
  read:()=>Promise<Revisioned<T>|null>;
  local:()=>Promise<T>;
  equal:(a:T,b:T)=>Promise<boolean>;
  merge:(remote:T)=>Promise<T>;
  write:(revision:number,data:T)=>Promise<{revision:number}>;
  skipEmptyCreate?:(data:T)=>boolean;
};

/** Never silently replace an account snapshot. The local merge uses the newest
 * on-device state inside the same queue as peer imports. */
export function reconcileAccountData<T>(io:Reconciliation<T>,wait?:(ms:number)=>Promise<void>){
  return retryAccountConflict(async()=>{
    if(!await io.allowed())return;
    const remote=await io.read();
    if(remote&&(!validRevision(remote.revision)||remote.data==null))throw new Error('502');
    if(!await io.allowed())return;
    let data=await io.local();
    if(remote){
      if(await io.equal(data,remote.data))return {data,revision:remote.revision};
      if(!await io.allowed())return;
      data=await io.merge(remote.data);
      if(await io.equal(data,remote.data))return {data,revision:remote.revision};
    }
    if(!await io.allowed())return;
    if(!remote&&io.skipEmptyCreate?.(data))return;
    const {revision}=await io.write(remote?.revision??0,data);
    if(!validRevision(revision)||revision<=(remote?.revision??0))throw new Error('502');
    return {data,revision};
  },wait);
}

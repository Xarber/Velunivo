// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {Router,raw,json,type Request,type Response} from 'express';
import {accountArchive,ArchiveError,ARCHIVE_LIMIT} from './accountArchive';
import type {AccountSession} from './accountSessions';
import {parseRideIndex,rideBlockBytes,rideDigests,rideHash} from './shared/rideIndex';
import {createUserClient,XCenterError,type AppFileEntry,type UserAppFiles} from './vendor/xcenter-id/index.js';

const digest=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
const nameOf=(hash:string)=>'vr2-'+Buffer.from(hash,'hex').toString('base64url')+'.gz';
const timeout=(ms=15000)=>({signal:AbortSignal.timeout(ms)});
const maxPacked=rideBlockBytes+4096;
/** Older builds sent octet-stream with Content-Encoding. Express may
 * already have removed that encoding, or Android may have removed just the
 * header. Accept either form only if the original bounded payload matches. */
function blockBody(req:Request,hash:string){
  const payload:unknown=req.body;
  if(!Buffer.isBuffer(payload)||!payload.length)throw new ArchiveError(422);
  if(!req.is('application/gzip')&&payload.length<=rideBlockBytes&&digest(payload)===hash)return payload;
  if(payload[0]!==0x1f||payload[1]!==0x8b)throw new ArchiveError(422);
  let plain:Buffer;
  try{
    plain=gunzipSync(payload,{maxOutputLength:rideBlockBytes});
  }catch(error){
    throw new ArchiveError((error as NodeJS.ErrnoException).code==='ERR_BUFFER_TOO_LARGE'?413:422);
  }
  if(!plain.length||digest(plain)!==hash)throw new ArchiveError(422);
  return plain;
}
function address(file:AppFileEntry){
  const found=/^vr2-([\w-]{43})\.gz$/.exec(file.name);
  if(!found||file.browseable!==false||file.editable===true||file.writable===true||
     !Number.isSafeInteger(file.size)||file.size<=0||file.size>maxPacked)return;
  const hash=Buffer.from(found[1],'base64url').toString('hex');
  return nameOf(hash)===file.name?hash:undefined;
}

type Inventory=Map<string,AppFileEntry>;
async function list(files:UserAppFiles){
  const byHash:Inventory=new Map(),pages=new Set<string>();
  let cursor:string|undefined;
  do{
    const page=await files.list({cursor,...timeout()});
    for(const entry of page.files){
      const hash=address(entry);
      if(hash)byHash.set(hash,entry);
    }
    cursor=page.nextCursor||undefined;
    if(cursor&&pages.has(cursor)||byHash.size>30000||pages.size>1000)throw new ArchiveError(502);
    if(cursor)pages.add(cursor);
  }while(cursor);
  return byHash;
}

async function download(files:UserAppFiles,file:AppFileEntry,hash:string){
  const res=await files.download(file.id,timeout(30000));
  if(!res.ok||!res.body)throw new ArchiveError(503);
  const reader=res.body.getReader(),pieces:Uint8Array[]=[];
  let size=0;
  for(;;){
    const part=await reader.read();
    if(part.done)break;
    size+=part.value.length;
    if(size>file.size||size>maxPacked){await reader.cancel();throw new ArchiveError(502);}
    pieces.push(part.value);
  }
  const packed=Buffer.concat(pieces);
  if(size!==file.size||digest(packed)!==file.sha256)throw new ArchiveError(502);
  const plain=gunzipSync(packed,{maxOutputLength:rideBlockBytes});
  if(digest(plain)!==hash)throw new ArchiveError(502);
  return packed;
}

async function upload(files:UserAppFiles,hash:string,bytes:Buffer){
  const packed=gzipSync(bytes,{level:3});
  const name=nameOf(hash);
  let transfer:string|undefined;
  try{
    const {id}=await files.uploadChunks({name,size:packed.length,browseable:false,editable:false,writable:false},
      (start,length)=>packed.subarray(start,start+length).toString('base64'),
      {...timeout(45000),onProgress:progress=>{transfer=progress.id;}});
    transfer=undefined;
    return {name,id,created:Date.now(),size:packed.length,sha256:digest(packed),
      browseable:false,editable:false,writable:false};
  }catch(error){
    if(transfer)await files.transfers.cancel(transfer,timeout(3000)).catch(()=>{});
    throw error;
  }
}

// Never accept a provider file ID or an owner from a client. Serialize changes
// per principal. Short-lived inventories cache only opaque metadata, no tokens.
export function rideFileRouter(issuer:string,clientId:string,
    sessionFor:(req:Request,res:Response)=>Promise<AccountSession|undefined>,fetcher=fetch){
  const router=Router();
  const recent=new Map<string,{until:number;files:Inventory}>();
  const pending=new Map<string,Promise<void>>();
  const run=async(req:Request,res:Response)=>{
    const session=await sessionFor(req,res);
    if(!session||session.binding!==req.get('x-sync-binding')){res.sendStatus(401);return;}
    if(!session.canSync||!session.portableSync){res.sendStatus(403);return;}
    const files=createUserClient({clientId,getAccessToken:()=>session.token,fetch:fetcher}).appFiles;
    const archive=accountArchive(issuer,clientId,session.token,'recorded-rides',fetcher);
    const owner=digest(session.subject);
    const blocks=async(force=false)=>{
      for(const [key,entry] of recent)if(entry.until<=Date.now())recent.delete(key);
      if(!force&&recent.has(owner))return recent.get(owner)!.files;
      const inventory=await list(files);
      if(recent.size>=32)recent.delete(recent.keys().next().value!);
      recent.set(owner,{files:inventory,until:Date.now()+90000});
      return inventory;
    };
    const locked=async()=>{
      if(req.path==='/index'){
        const current=await archive.read(true);
        if(req.method==='GET'){
          res.json(current??{revision:0,data:null});return;
        }
        const match=/^"(\d{1,12})"$/.exec(req.get('if-match')??'');
        if(!match){res.sendStatus(428);return;}
        const revision=Number(match[1]);
        if(revision!==(current?.revision??0)){res.sendStatus(409);return;}
        const prior=(current?.data as {schema?:number})?.schema===2
          ?rideDigests(parseRideIndex(current?.data)):new Set<string>();
        const removing=req.method==='DELETE';
        if(removing&&!current){res.sendStatus(404);return;}
        const index=removing?undefined:parseRideIndex(req.body);
        const required=index?rideDigests(index):new Set<string>();
        const inventory=await blocks(true);
        for(const hash of required)if(!inventory.has(hash)){res.sendStatus(409);return;}
        // Commit last. An interrupted or conflicted upload can resume from
        // existing content and cannot make an incomplete history current.
        const result=index?await archive.write(revision,index,true):await archive.remove(revision,true);
        const discard=[...inventory].filter(([hash,entry])=>!required.has(hash)&&
          (removing||prior.has(hash)||entry.created<Date.now()-86400000&&entry.created>1e12));
        if(result)res.json(result);else res.sendStatus(204);
        for(let i=0;i<discard.length;i+=4){
          await Promise.allSettled(discard.slice(i,i+4).map(async([hash,file])=>{
            await files.delete(file.id,timeout(4000));
            inventory.delete(hash);
          }));
        }
        return;
      }
      const inventory=await blocks();
      if(req.path==='/blocks'){res.json([...inventory.keys()]);return;}
      const hash=req.params.hash;
      if(!rideHash(hash)){res.sendStatus(422);return;}
      const file=inventory.get(hash);
      if(req.method==='GET'){
        if(!file){recent.delete(owner);res.sendStatus(409);return;}
        const packed=await download(files,file,hash);
        res.set('Content-Encoding','gzip').type('application/octet-stream').send(packed);
        return;
      }
      const bytes=blockBody(req,hash);
      if(!file)inventory.set(hash,await upload(files,hash,bytes));
      res.sendStatus(204);
    };
    const task=(pending.get(owner)??Promise.resolve()).then(locked,locked);
    pending.set(owner,task);
    try{await task;}
    catch(error){
      recent.delete(owner);
      let status=error instanceof ArchiveError||error instanceof XCenterError?error.status:
        error instanceof Error&&['413','422'].includes(error.message)?Number(error.message):503;
      if(error instanceof XCenterError&&status===409&&/quota|storage/i.test(error.message))status=413;
      if(status===412||status===404)status=409;
      if(!res.headersSent&&error instanceof XCenterError&&[429,503].includes(status)&&
         error.retryAfter&&/^\d{1,8}$/.test(error.retryAfter))res.set('Retry-After',error.retryAfter);
      if(!res.headersSent)res.sendStatus([401,403,409,413,422,426,429,502,507].includes(status)?status:503);
    }finally{if(pending.get(owner)===task)pending.delete(owner);}
  };
  router.get('/index',run);
  router.put('/index',json({limit:ARCHIVE_LIMIT}),run);
  router.delete('/index',run);
  router.get('/blocks',run);
  router.get('/blocks/:hash',run);
  router.put('/blocks/:hash',raw({type:['application/octet-stream','application/gzip'],limit:maxPacked}),run);
  return router;
}

// SPDX-License-Identifier: AGPL-3.0-only
import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';
import type {Request,Response} from 'express';
import {parsePairingData,type PairingData} from './shared/pairingData';
import type {AccountSession} from './accountSessions';
import {createUserClient,XCenterError} from './vendor/xcenter-id/index.js';

const collection='velunivo-scooter-keys';
const id='current';
const domain='velunivo:pairings:v1';
export function pairingEnvelope(client:string,secret:string,subject:string){
  const aad=Buffer.from(JSON.stringify([domain,client,subject]));
  const key=hkdfSync('sha256',secret,client,aad,32);
  return {
    seal(data:PairingData){
      const iv=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',key,iv);
      cipher.setAAD(aad);
      const encrypted=Buffer.concat([cipher.update(JSON.stringify(parsePairingData(data)),'utf8'),cipher.final()]);
      return {schema:1,box:Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64')};
    },
    open(value:unknown){
      const payload=value as {schema:number;box:string};
      if(payload?.schema!==1||typeof payload.box!=='string'||payload.box.length>64000)throw new Error('502');
      const bytes=Buffer.from(payload.box,'base64');
      const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
      decipher.setAAD(aad);
      decipher.setAuthTag(bytes.subarray(12,28));
      const plain=Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]);
      return parsePairingData(JSON.parse(plain.toString()));
    },
  };
}

export function sameBrowser(req:Request,session:AccountSession){
  return session.native===false&&!req.get('authorization')&&req.get('x-sync-binding')===session.binding&&
    req.get('sec-fetch-site')==='same-origin'&&
    ((!req.get('origin')&&req.method==='GET')||req.get('origin')==='https://velunivo.xcenter.it');
}

export async function accountPairings(req:Request,res:Response,session:AccountSession,clientId:string,secret:string){
  // Ordinary web sessions have no pairing access. A browser grant is issued
  // only after a new, account-bound authorization and never accepts a bearer.
  const allowed=session.native===false
    ?session.webPairingAccess===true&&sameBrowser(req,session)&&req.get('x-pairing-consent')==='enabled'
    :!req.get('origin')&&/^Bearer [a-f0-9]{64}$/.test(req.get('authorization')??'');
  if(!session.canSync||!session.portableSync||!allowed){res.sendStatus(403);return;}
  if(req.method==='GET'&&req.query.metadata!=='1'&&req.get('x-pairing-consent')!=='enabled'){
    res.sendStatus(403);return;
  }
  const {records}=createUserClient({clientId,getAccessToken:()=>session.token});
  const envelope=pairingEnvelope(clientId,secret,session.subject);
  const signal=AbortSignal.timeout(8000);
  try{
    if(req.method==='GET'){
      const stored=await records.get(collection,id,{signal});
      if(stored.public!==false||stored.shared!==false)throw new Error('502');
      const revision=stored.revision;
      if(req.query.metadata==='1'){res.json({revision});return;}
      res.json({revision,data:envelope.open(stored.data)});return;
    }
    const match=/^"(\d{1,12})"$/.exec(req.get('if-match')??'');
    if(!match){res.sendStatus(428);return;}
    const revision=Number(match[1]);
    if(req.method==='DELETE'&&revision>0){
      await records.delete(collection,id,{revision,signal});
      res.sendStatus(204);return;
    }
    if(req.method!=='PUT'){res.sendStatus(405);return;}
    if(req.get('x-pairing-consent')!=='enabled'){res.sendStatus(403);return;}
    const data=envelope.seal(parsePairingData(req.body));
    const updated=await records.put(collection,id,{data,public:false,readers:[]},{revision,signal});
    res.json({revision:updated.revision});
  }catch(error){
    const status=error instanceof XCenterError?error.status:error instanceof Error&&error.message==='422'?422:503;
    res.sendStatus([401,403,404,409,412,413,422].includes(status)?status:503);
  }
}

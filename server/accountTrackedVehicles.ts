// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import type {Request,Response} from 'express';
import type {AccountSession} from './accountSessions';
import {createUserClient,XCenterError,type TrackedData,type TrackedItem} from './vendor/xcenter-id/index.js';
import {parseVehicleObservation,type VehicleObservation} from './shared/trackedVehicle';

type User=Pick<ReturnType<typeof createUserClient>,'records'|'trackedItems'>;
const collection='velunivo-tracked-vehicles';
const observed='Last seen (UTC)';
const labels=new Set([observed,'Accuracy (m)','Estimated range (km)','Odometer (km)']);
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id);
const validRevision=(value:number)=>Number.isSafeInteger(value)&&value>0;

function projection(v:VehicleObservation,previous?:TrackedData):TrackedData{
  const fields:NonNullable<TrackedData['fields']>=[
    {label:observed,icon:'location',value:new Date(v.at).toISOString()},
    {label:'Accuracy (m)',icon:'location',value:v.accuracy},
  ];
  if(v.rangeKm!==undefined)fields.push({label:'Estimated range (km)',icon:'speedometer',value:v.rangeKm});
  if(v.odometerKm!==undefined)fields.push({label:'Odometer (km)',icon:'speedometer',value:v.odometerKm});
  // The provider replaces arrays. Keep user-defined fields and icon edits.
  const custom=previous?.fields?.filter(field=>!labels.has(field.label))??[];
  if(fields.length+custom.length>32)throw new Error('409');
  return {name:v.name,icon:previous?.icon||'bicycle',location:{latitude:v.latitude,longitude:v.longitude},
    battery:v.battery??null,fields:[...fields,...custom]};
}

function seen(data:TrackedData){
  const at=data.fields?.find(field=>field.label===observed)?.value;
  return typeof at==='string'?Date.parse(at):NaN;
}

function signature(data:TrackedData){
  // Identify a successful create if the SDK response or index write was lost.
  // Never publish the private handle or serial as a custom field.
  const date=seen(data);
  return createHash('sha256').update(JSON.stringify([data.name,date,data.location?.latitude,data.location?.longitude])).digest('hex');
}

function code(error:unknown){
  if(error instanceof XCenterError)return error.status;
  return error instanceof Error&&/^(409|410|422)$/.test(error.message)?Number(error.message):503;
}

/** One private mapping per user, source app and controller. Two devices racing
 * to create the same item must first win a revision-zero reservation. Never
 * retry an ambiguous create by issuing a second POST. */
export async function publishObservation(
  user:User,clientId:string,v:VehicleObservation,linked:boolean,signal:AbortSignal,
){
  const {records,trackedItems}=user;
  const index=await records.get(collection,v.handle,{signal}).catch(error=>{
    if(code(error)===404)return;
    throw error;
  });
  const put=async(data:{id:string}|{pending:string},revision:number)=>{
    const stored=await records.put(collection,v.handle,{public:false,readers:[],data},{revision,signal});
    if(!validRevision(stored.revision)||stored.revision<=revision)throw new Error('502');
    return stored.revision;
  };
  if(!index){
    if(linked)throw new Error('410');
    const data=projection(v);
    const reserved=await put({pending:signature(data)},0);
    const created=await trackedItems.create(data,{signal}).catch(async error=>{
      // Release a reservation only after an explicit rejection with no write.
      if([400,401,403,409,413,422,429].includes(code(error))){
        await records.delete(collection,v.handle,{revision:reserved,signal}).catch(()=>{});
      }
      throw error;
    });
    if(!validId(created.id)||!validRevision(created.revision))throw new Error('502');
    await put({id:created.id},reserved);
    return {at:v.at};
  }
  if(index.public!==false||index.shared!==false||!validRevision(index.revision))throw new Error('502');
  const pointer=index.data as {id?:string;pending?:string};
  if(!validId(pointer?.id)&&!(typeof pointer?.pending==='string'&&/^[a-f0-9]{64}$/.test(pointer.pending)))throw new Error('502');
  let id=pointer.id;
  for(let attempt=0;attempt<3;attempt++){
    const {items}=await trackedItems.list({signal});
    const owned=items.filter(item=>item.client===clientId&&validId(item.id)&&validRevision(item.revision));
    if(!id){
      const matches=owned.filter(item=>signature(item.data)===pointer.pending);
      if(matches.length!==1)throw new Error('409');
      id=matches[0].id;
      await put({id},index.revision);
    }
    const current:TrackedItem|undefined=owned.find(item=>item.id===id);
    if(!current)throw new Error('410');
    const at=seen(current.data);
    if(Number.isFinite(at)&&at>=v.at)return {at};
    if(!Number.isFinite(at)&&current.updated>=v.at)throw new Error('409');
    try{
      const changed=await trackedItems.update(id,current.revision,projection(v,current.data),{signal});
      if(changed.id!==id||!validRevision(changed.revision)||changed.revision<=current.revision)throw new Error('502');
      return {at:v.at};
    }catch(error){
      if(code(error)!==409||attempt===2)throw error;
      // Do not spin on a quota error. Retry only after a different revision.
      const refreshed=(await trackedItems.list({signal})).items.find(item=>item.client===clientId&&item.id===id);
      if(!refreshed||refreshed.revision===current.revision)throw error;
    }
  }
  throw new Error('409');
}

export async function accountTrackedVehicles(req:Request,res:Response,session:AccountSession,clientId:string){
  if(!session.canSync||!session.canTrack||req.get('x-vehicle-sharing')!=='enabled'){
    res.sendStatus(403);return;
  }
  try{
    const v=parseVehicleObservation(req.body);
    const user=createUserClient({clientId,getAccessToken:()=>session.token});
    const result=await publishObservation(user,clientId,v,req.get('x-tracked-link')==='existing',AbortSignal.timeout(10500));
    res.json(result);
  }catch(error){
    const status=code(error);
    res.sendStatus([401,403,409,410,413,422,429].includes(status)?status:503);
  }
}

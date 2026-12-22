// SPDX-License-Identifier: AGPL-3.0-only
import type {NavigationActivity} from './liveActivity';
import {vehicleActivityKey} from './vehicleActivity';

type Update={
 props?:NavigationActivity;
 connection?:number;
 foreground:boolean;
 result?:(shown:boolean)=>void;
};

/** One writer, with at most one waiting update. A previous native end must
 * finish before we try to find or update the next vehicle instance. */
export function vehicleActivityPublisher(
 sync:(props?:NavigationActivity)=>Promise<boolean>,
 clock:()=>number=Date.now,
){
 let pending:Update|undefined;
 let writing=false;
 let last:{key:string;next:number}|undefined;
 async function drain(){
  if(writing)return;
  writing=true;
  try{
   while(pending){
    const job:Update=pending;
    pending=undefined;
    const {props,connection,foreground}=job;
    const key=JSON.stringify([connection,foreground,vehicleActivityKey(props)]);
    const now=clock();
    if(last?.key===key&&now<last.next)continue;
    let shown=false,failed=false;
    try{shown=await sync(props);}catch{failed=true;}
    // An unavailable or failed presentation must not silence the whole
    // heartbeat. Foreground, a new link or a changed status bypass this limit.
    const delay=failed||(!shown&&props)?1500:props?15000:Infinity;
    last={key,next:now+delay};
    if(!pending)job.result?.(shown);
   }
  }finally{writing=false;}
 }
 return (update:Update)=>{pending=update;return drain();};
}


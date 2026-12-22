// Detect a local edit while an account snapshot is being hashed or validated.
let editEpoch=0,rideEpoch=0;
export const rideEditEpoch=()=>rideEpoch;
export const dataEditEpoch=()=>editEpoch;
export const noteDataMutation=(scope:'all'|'other'|'rides'='all')=>{
 editEpoch++;if(scope!=='other')rideEpoch++;
};
let revision=0;export const getAppDataRevision=()=>revision;
const listeners=new Set<()=>void>();
export const refreshAppData=()=>{noteDataMutation();revision++;for(const fn of listeners)fn();};
export function subscribeDataChange(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}

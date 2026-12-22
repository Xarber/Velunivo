// Detect a local edit while an account snapshot is being hashed or validated.
let editEpoch=0;
export const dataEditEpoch=()=>editEpoch;
export const noteDataMutation=()=>{editEpoch++;};
let revision=0;export const getAppDataRevision=()=>revision;
const listeners=new Set<()=>void>();
export const refreshAppData=()=>{noteDataMutation();revision++;for(const fn of listeners)fn();};
export function subscribeDataChange(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}

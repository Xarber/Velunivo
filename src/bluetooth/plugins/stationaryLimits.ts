// SPDX-License-Identifier: AGPL-3.0-only
/** Local to one physical scooter. The extension and every value above 5
 * exist only in this process and are never restored from a backup. */
export const normalMaximum=5;
export const extendedMaximum=10;
export const defaultLimits={lockLimitKmh:2,unlockLimitKmh:2,speedLimitKmh:0,wheelLimitKmh:2};
export type ControlLimits=typeof defaultLimits;
export type LimitKey=keyof ControlLimits;

export function validLimit(value:unknown,maximum=extendedMaximum):value is number {
  return typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=maximum;
}

export function readLimits(input?:Partial<ControlLimits>|null):ControlLimits {
  const limits={...defaultLimits};
  for(const key of Object.keys(limits) as LimitKey[]){
    const value=input?.[key];
    if(validLimit(value))limits[key]=value;
  }
  return limits;
}

export function createExtendedRange(){
  let enabled=false;
  const listeners=new Set<()=>void>();
  const temporary=new Map<string,Partial<ControlLimits>>();
  const emit=()=>listeners.forEach(listener=>listener());
  return {
    enabled:()=>enabled,
    subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};},
    set(active:boolean){
      if(active===enabled)return;
      temporary.clear();
      enabled=active;
      emit();
    },
    setOverride(serial:string,key:LimitKey,value:number){
      if(!validLimit(value,enabled?extendedMaximum:normalMaximum))return false;
      const next={...temporary.get(serial)};
      if(value>normalMaximum)next[key]=value;
      else delete next[key];
      if(Object.keys(next).length)temporary.set(serial,next);else temporary.delete(serial);
      emit();
      return true;
    },
    current(serial:string,stored:ControlLimits):ControlLimits {
      const current=readLimits(stored);
      for(const key of Object.keys(current) as LimitKey[]){
        current[key]=temporary.get(serial)?.[key]??Math.min(current[key],normalMaximum);
      }
      return current;
    },
    maximum:()=>enabled?extendedMaximum:normalMaximum,
  };
}
export const extendedRange=createExtendedRange();

export function withinStationarySpeed(speed:unknown,limit:number) {
  return validLimit(limit,extendedRange.maximum())&&typeof speed==='number'&&
    Number.isFinite(speed)&&speed>=0&&speed<=limit/3.6;
}

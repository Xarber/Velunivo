// SPDX-License-Identifier: AGPL-3.0-only
import type {ScooterKey} from '../../server/shared/pairingData';

// iOS peripheral identifiers are local. When a scooter has no local radio
// association, stage its key for an explicit scan and a verified serial match.
// No persistent staging file or automatic connection to an unknown device.
let staged=new Map<string,ScooterKey>(),expires=0,version=0;
let timer:ReturnType<typeof setTimeout>|undefined;
export function clearPendingKeys(){version++;staged.clear();expires=0;clearTimeout(timer);timer=undefined;}
export function pairingVersion(){return version;}
export function stagePendingKeys(keys:ScooterKey[]){
  clearTimeout(timer);
  staged=new Map(keys.map(key=>[key.vehicleId,key]));expires=Date.now()+150000;
  if(staged.size){
    timer=setTimeout(()=>{staged.clear();expires=0;},150000);
    timer.unref?.();
  }
}
export async function takePendingKey(id:string,permitted:()=>Promise<boolean>){
  if(Date.now()>=expires){staged.clear();return;}
  const key=staged.get(id);
  if(!key||!await permitted()||Date.now()>=expires||key!==staged.get(id))return;
  staged.delete(id);
  return key;
}

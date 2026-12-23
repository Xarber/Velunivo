import {t} from '../i18n/core';
import {NavigationActivity} from './liveActivity';
export type AndroidActivityId='velunivo-navigation'|'velunivo-spectator'|'velunivo-test'|'velunivo-recording'|'velunivo-vehicle';
export interface AndroidLiveContent {body:string;chip:string;url:string;updatedAt:number;oldLabel:string;profileTarget?:string;profileLabel?:string;vehicleTarget?:string;vehicleAction?:string;openForUnlock?:boolean;expiresAt?:number;}
/** Public viewer displays intentionally omit all private vehicle metrics even if supplied accidentally. */
export function androidLiveContent(id:AndroidActivityId,p:NavigationActivity,url:string,oldLabel:string,viewerLabel:string,now=Date.now()):AndroidLiveContent{
 const shortcut=id!=='velunivo-spectator'&&id!=='velunivo-test'&&p.vehicleStatus!=='pairing'&&p.profileTarget?.startsWith('vehicle-profile:')&&p.profileLabel?
   {profileTarget:p.profileTarget,profileLabel:p.profileLabel}:{};
 if((id==='velunivo-vehicle'||id==='velunivo-test')&&p.vehicleStatus){
  if(p.vehicleStatus==='reconnecting')return {body:[p.vehicleName,p.turn].filter(Boolean).join('\n'),
   chip:'',url,updatedAt:p.updatedAt??now,oldLabel:t('Disconnected'),expiresAt:p.reconnectUntil};
  const battery=p.batteryPercent===undefined?'':p.batteryPercent+'%'+(p.batteryOld?' · '+(p.oldLabel||oldLabel):'');
  const label=p.vehicleStatus==='pairing'?p.turn:[battery,p.remaining].filter(Boolean).join(' · ');
  const action=id==='velunivo-vehicle'?(p.retryTarget|| (p.promptLockEnabled?p.promptLockTarget:undefined)):undefined;
  return {...shortcut,body:[p.vehicleName,label].filter(Boolean).join('\n'),chip:battery.slice(0,7),url,
   updatedAt:p.updatedAt??now,oldLabel:t('Old'),...(action?{vehicleTarget:action,openForUnlock:p.unlockOpensApp&&action.startsWith('ride-prompt:unlock:'),vehicleAction:p.retryLabel||p.promptLockLabel}:{})};
 }
 const extras=id==='velunivo-spectator'?'':`${p.batteryPercent!==undefined?` · ${p.batteryPercent}%${p.batteryOld?` (${p.oldLabel||oldLabel})`:''}`:''}${p.viewerCount!==undefined?` · ${p.viewerCount} ${viewerLabel}`:''}${p.groupCount!==undefined?` · ${p.groupCount} ${t('riders')}`:''}`;
 return {...shortcut,body:`${id!=='velunivo-spectator'&&p.regroup?p.regroup+'\n':''}${id!=='velunivo-spectator'&&p.joinRequest?t('Join request')+' · '+p.joinRequest+'\n':''}${p.turn} · ${p.distance}\n${p.arrival} · ${p.minutes} · ${p.remaining}${extras}`,chip:p.minutes.trim().slice(0,7),url,updatedAt:p.updatedAt??now,oldLabel};
}

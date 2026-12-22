// SPDX-License-Identifier: AGPL-3.0-only
import {PROFILES} from './pro2ShfwLayout';

export const PROFILE_ICONS = {
  'leaf-outline':'Leaf','flash-outline':'Lightning','speedometer-outline':'Speedometer',
  'bicycle-outline':'Bicycle','walk-outline':'Walking','car-sport-outline':'Sports car',
  'home-outline':'Home','school-outline':'School','briefcase-outline':'Work',
  'sunny-outline':'Sun','moon-outline':'Moon','snow-outline':'Snow',
  'rocket-outline':'Rocket','flame-outline':'Flame','planet-outline':'Planet',
  'flag-outline':'Flag','trail-sign-outline':'Trail','compass-outline':'Compass',
  'navigate-outline':'Navigation','shield-outline':'Shield','battery-charging-outline':'Battery',
  'star-outline':'Star','paw-outline':'Paw','cafe-outline':'Coffee',
} as const;
export type ProfileIcon = keyof typeof PROFILE_ICONS;
export type ProfileLabel = {name:string;icon?:ProfileIcon};
export interface ShfwPreferences {
  labels:readonly ProfileLabel[];
  autoLights:boolean;
  calibration:boolean;
  wheelLimitKmh:number;
}
export const DEFAULT_WHEEL_LIMIT_KMH=2;
export function validWheelLimit(value:unknown):value is number {
  return typeof value==='number' && Number.isInteger(value) && value>=0 && value<=10;
}
export function belowWheelLimit(speed:unknown,limit:number) {
  return validWheelLimit(limit)&&typeof speed==='number'&&Number.isFinite(speed)&&speed>=0&&
    (limit===0 ? speed===0 : speed<limit/3.6);
}

export function normalizeLabel(value:Partial<ProfileLabel>|undefined):ProfileLabel {
  const name=typeof value?.name==='string'?Array.from(value.name.replace(/[\u0000-\u001F\u007F]/g,'').trim()).slice(0,18).join(''):'';
  const icon=value?.icon;
  return {name,...(icon && Object.prototype.hasOwnProperty.call(PROFILE_ICONS,icon)?{icon}:{})};
}

export function readPreferences(raw:string|null): ShfwPreferences {
  let saved:Partial<ShfwPreferences>|null=null;
  try {saved=JSON.parse(raw||'null');} catch { /* Missing and invalid settings opt out. */ }
  return {
    autoLights:saved?.autoLights===true,calibration:saved?.calibration===true,
    wheelLimitKmh:validWheelLimit(saved?.wheelLimitKmh)?saved.wheelLimitKmh:DEFAULT_WHEEL_LIMIT_KMH,
    labels:PROFILES.map(profile=>normalizeLabel(saved?.labels?.[profile-1])),
  };
}

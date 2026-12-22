// SPDX-License-Identifier: AGPL-3.0-only
import {ControlLimits,readLimits,validLimit,defaultLimits} from './stationaryLimits';
import {PROFILES,ProfileNumber,profileNumber} from './pro2ShfwLayout';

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
export interface ShfwPreferences extends ControlLimits {
  labels:readonly ProfileLabel[];
  autoLights:boolean;
  autoProfile:boolean;
  primaryProfile:ProfileNumber;
  alternateProfile:ProfileNumber;
  calibration:boolean;
}
export const DEFAULT_WHEEL_LIMIT_KMH=defaultLimits.wheelLimitKmh;
export function validWheelLimit(value:unknown):value is number {
  return validLimit(value);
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
  const primaryProfile=profileNumber(saved?.primaryProfile)?saved.primaryProfile:1;
  const alternateProfile=profileNumber(saved?.alternateProfile)&&saved.alternateProfile!==primaryProfile?
    saved.alternateProfile:primaryProfile===2?1:2;
  return {
    primaryProfile,alternateProfile,
    autoProfile:saved?.autoProfile===true&&saved.primaryProfile===primaryProfile&&saved.alternateProfile===alternateProfile,
    autoLights:saved?.autoLights===true,calibration:saved?.calibration===true,
    ...readLimits(saved),
    labels:PROFILES.map(profile=>normalizeLabel(saved?.labels?.[profile-1])),
  };
}

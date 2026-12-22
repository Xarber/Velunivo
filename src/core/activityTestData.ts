// SPDX-License-Identifier: AGPL-3.0-only
import {ridingPromptProps} from './ridingPrompt';
import type {NavigationActivity} from './liveActivity';
import {batteryColor} from '../bluetooth/telemetry';
import {t} from '../i18n/core';

export const previewLabels={
  navigation:'Navigation',recording:'Recording trip',shared:'Shared trip',
  'vehicle-connected':'Connected vehicle','riding-prompt':'Are you riding?',
} as const;
export type PreviewLayout=keyof typeof previewLabels;
// Retain the old programmatic shortcuts for existing test tools.
export type ActivityTestKind=PreviewLayout|'vehicle-pairing'|'regroup'|'join-approval'|'charging'|'stale';

export function previewOptions(kind:PreviewLayout,pairing=false,android=false) {
  const vehicle=kind==='vehicle-connected',prompt=kind==='riding-prompt';
  const ride=kind==='recording'||kind==='navigation';
  return {
    profile:!android&&(ride||prompt||(vehicle&&!pairing)),
    ride,vehicle,prompt,turn:kind==='navigation',timer:kind==='recording',
    eta:kind==='navigation'||kind==='shared', battery:ride||(vehicle&&!pairing),
    charging:!android&&(ride||(vehicle&&!pairing)), lock:!android&&(prompt||(vehicle&&!pairing)),
    icon:!android&&(prompt||(vehicle&&!pairing)), range:vehicle&&!pairing,
  };
}

function demoBattery(p:Partial<NavigationActivity>,now:number,initial:number) {
  const percent=Number.isFinite(p.batteryPercent)?Math.max(0,Math.min(100,Math.round(p.batteryPercent!))):initial;
  const old=!!p.batteryOld, charging=!old&&p.batterySymbol==='battery.100percent.bolt';
  return {batteryPercent:percent,batteryOld:old,batteryUpdatedAt:now-(old?120000:0),oldLabel:t('Old'),
    batteryColor:old?'#E49235':charging?'#39C982':batteryColor(percent),
    batterySymbol:charging?'battery.100percent.bolt' as const:
      `battery.${percent<13?0:percent<38?25:percent<63?50:percent<88?75:100}percent` as const};
}

/** Test layouts share production renderers. Only display data crosses the boundary.
 * Real operation targets, vehicle IDs and group approval tokens are never accepted. */
export function activityTestData(kind:ActivityTestKind='navigation',p:Partial<NavigationActivity>={},now=Date.now()):NavigationActivity {
  const promptVehicleSymbol=p.promptVehicleSymbol==='bicycle'?'bicycle':'scooter';
  const locked=p.promptLockTarget==='ride-prompt:unlock:demo';
  const lock=promptVehicleSymbol==='scooter'&&p.promptLockTarget!==''?{
    promptLockLabel:t(locked?'Unlock vehicle':'Lock vehicle'),
    promptLockTarget:`ride-prompt:${locked?'unlock':'lock'}:demo`,promptLockEnabled:false,
  }:{};
  const shortcut=p.profileNumber===1||p.profileNumber===2?{
    profileTarget:'vehicle-profile:demo',profileNumber:p.profileNumber,profileLabel:t('Profile')+' '+p.profileNumber,
  }:{};
  if(kind==='vehicle-connected'||kind==='vehicle-pairing'){
    const vehicleName=p.vehicleName?.trim().slice(0,60)||'City Pro';
    const empty={updatedAt:now,vehicleName,symbol:'arrow.up' as const,distance:'',minutes:'',arrival:'',remaining:''};
    if(p.vehicleStatus==='reconnecting'&&kind==='vehicle-connected')return {...empty,vehicleStatus:'reconnecting',
      turn:t('Reconnecting to Bluetooth…'),oldLabel:t('Disconnected')};
    if(kind==='vehicle-pairing'||p.vehicleStatus==='pairing')return {...empty,vehicleStatus:'pairing',
      turn:t('Pair again. Toggle the headlight once to confirm.'),retryTarget:'vehicle-retry:demo',retryLabel:t('Retry now')};
    return {...empty,vehicleStatus:'connected',turn:vehicleName,promptVehicleSymbol,...lock,...shortcut,...demoBattery(p,now,72),
      remaining:p.batteryOld?'':p.remaining?.trim()??'≈ 22.4 km'};
  }
  if(kind==='riding-prompt')return {
    ...ridingPromptProps({state:'idle',message:'',fields:{},extensions:{}}),promptVehicleSymbol,
    ...(p.promptLockTarget?lock:{}),...shortcut,
  };
  const shared=kind==='shared',recording=kind==='recording';
  const remaining=p.remaining?.trim()||'2.5 km';
  const arrival=p.arrival?.trim()||new Date(now+600000).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});
  const eta={updatedAt:now,remaining,minutes:p.minutes?.trim()||'10 min',arrival,arrivalLabel:t('Arrival')};
  if(shared)return {...eta,distance:remaining,symbol:'flag.fill',turn:t('Viewing shared trip')};
  const timer=p.timer?.trim()||'12:34';
  const approval=kind==='join-approval'?'Alex':p.joinRequest;
  const regroup=kind==='regroup'?t('Regroup requested')+' · Alex':p.regroup;
  const result:NavigationActivity={
    ...eta,...shortcut,turn:t('Live Activity test · Turn right'),symbol:'arrow.turn.up.right',distance:p.distance?.trim()||'100 m',
    ...demoBattery({...p,batteryOld:kind==='stale'||p.batteryOld,
      batterySymbol:kind==='charging'?'battery.100percent.bolt':p.batterySymbol},now,64),
    groupCount:p.groupCount??3,viewerCount:p.viewerCount??2,
    ...(regroup?{regroup}:{}),
    ...(approval?{joinRequest:approval,requestLabel:t('Join request'),
      approveTarget:'group-approval:TEST1234:00000000000000000000000000000000:1',
      declineTarget:'group-approval:TEST1234:00000000000000000000000000000000:0'}:{}),
  };
  if(kind==='stale')result.updatedAt=now-120000;
  if(recording)return {...result,recording:true,symbol:'record.circle',turn:t('Recording trip'),timer,
    arrival:t('Trip time')+' · '+timer,distance:p.distance?.trim()||'22 km/h',minutes:remaining,remaining:t('Travelled')};
  return result;
}

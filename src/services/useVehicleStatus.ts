// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState} from 'react';
import {AppState,Platform} from 'react-native';
import * as Notifications from 'expo-notifications';
import {bluetoothBridge} from '../bluetooth/service';
import {useBluetoothPreferences,useBluetoothVehicle} from '../bluetooth/react';
import {activateActivityProfile,profileActivityFields} from './profileActivity';
import {vehicleActivityPublisher} from '../core/vehicleActivityPublisher';
import {needsPairing,vehicleActivityProps,vehicleReconnectUntil} from '../core/vehicleActivity';
import {useStore} from './store';
import {notifyRejectedPairing,notifyRideEvent} from './localNotifications';
import {useProximitySettings} from '../bluetooth/plugins/proximity';
import {handleRidingPromptLock,retryRejectedPairing,unlockNeedsApp} from './ridingPrompt';
import {hasVehicleActivity,observeVehicleAction,syncVehicleActivity} from './useNavigationActivity';
import {t} from '../i18n/core';
import {diagnostic} from '../core/diagnosticEvents';

export async function handleVehicleAction(target:string,tapped=Date.now()){
 if(target.startsWith('vehicle-profile:')){
  try{
   await activateActivityProfile(target,tapped);
   diagnostic('bluetooth','activity-profile-confirmed');
  }catch{
   diagnostic('bluetooth','activity-profile-unconfirmed');
   await notifyRideEvent('vehicle-profile-failed','Profile change not confirmed',t('Check the active profile on your scooter.'));
  }
 }else if(target.startsWith('vehicle-retry:')){
  let id:string;try{id=decodeURIComponent(target.slice('vehicle-retry:'.length));}catch{return;}
  await retryRejectedPairing(id).catch(()=>{}); // The persistent pairing banner remains actionable.
 }else if(/^ride-prompt:(lock|unlock):/.test(target)){
  try{
   await handleRidingPromptLock(target,tapped);
   diagnostic('bluetooth','activity-lock-confirmed');
  }catch{
   diagnostic('bluetooth','activity-lock-unconfirmed');
   await notifyRideEvent('vehicle-control-failed','Vehicle control failed',t('The scooter did not confirm the lock change. Check it before leaving.'));
  }
 }
}

/** Operates on an existing real connection only. Never starts scanning or grants permissions. */
export function useVehicleStatus(inRide:boolean,foreground:boolean,recordingConsent:boolean){
 const {profile,vehicles,ready,navigationOptions:n}=useStore();
 const {preferences,associationsReady}=useBluetoothPreferences();
 const snapshot=useBluetoothVehicle(profile.id);
 const id=snapshot.vehicleId;
 const saved=id?bluetoothBridge.association(id):undefined;
 const {state:proximity}=useProximitySettings(saved?.identity.serial);
 const rejected=needsPairing(snapshot,saved);
 const alerts=n.localNotifications||(recordingConsent&&n.autoBluetoothRecording);
 const enabled=ready&&associationsReady&&Platform.OS!=='web';
 const restoring=useRef<number|undefined>(undefined);
 const [publish]=useState(()=>vehicleActivityPublisher(syncVehicleActivity));
 const attempt=useRef<string|undefined>(undefined);
 const alerted=useRef<string|undefined>(undefined);
 // Listen during the actual Bluetooth callback. React may defer rendering a
 // background screen until the foreground transition, long after reconnection.
 useEffect(()=>{
  if(!enabled)return;
  let timer:ReturnType<typeof setTimeout>|undefined,scheduled:number|undefined;
  let stopped=false,hardware:ReturnType<typeof bluetoothBridge.shfw>,offHardware:(()=>void)|undefined;
  const refresh=()=>{
   if(stopped)return;
   const now=Date.now(),active=AppState.currentState==='active';
   const backgroundIOS=Platform.OS==='ios'&&!active;
   let current=bluetoothBridge.getSnapshot();
   // An iOS relaunch may rehydrate the existing Activity before the bridge
   // has re-authenticated. Never end it on that first empty snapshot.
   const booting=!current.connectedAt&&!current.linkLostAt&&!current.simulated&&
    (current.state==='idle'||current.state==='connecting'||current.state==='authenticating'||current.state==='reconnecting');
   if(Platform.OS==='ios'&&n.liveActivities&&!inRide&&preferences.autoReconnect&&booting){
    const paired=bluetoothBridge.association(profile.id);
    if(paired&&!paired.simulated&&(!current.vehicleId||current.vehicleId===profile.id)&&
       (restoring.current!==undefined||hasVehicleActivity())){
     restoring.current??=now;
     current={...current,vehicleId:profile.id,device:paired.device,pluginId:paired.pluginId,linkLostAt:restoring.current};
    }
   }else restoring.current=undefined;
   const vehicleId=current.vehicleId;
   const next=vehicleId&&n.liveActivities&&!inRide?bluetoothBridge.shfw(vehicleId):undefined;
   if(next!==hardware){
    offHardware?.();hardware=next;offHardware=hardware?.subscribe(refresh);
   }
   const association=vehicleId?bluetoothBridge.association(vehicleId):undefined;
   const selected=vehicleId===profile.id?profile:vehicles.find(v=>v.id===vehicleId);
   const payload=n.liveActivities&&selected?vehicleActivityProps(current,association,selected,preferences,n.unit,inRide,now,backgroundIOS):undefined;
   if(payload?.promptLockTarget?.startsWith('ride-prompt:unlock:')&&vehicleId)payload.unlockOpensApp=unlockNeedsApp(vehicleId);
   const until=payload?.vehicleStatus==='reconnecting'?vehicleReconnectUntil(current,backgroundIOS):undefined;
   if(scheduled!==until){
    if(timer)clearTimeout(timer);
    scheduled=until;
    if(until)timer=setTimeout(()=>{scheduled=undefined;refresh();},Math.max(1,until-now+1));
   }
   if(payload?.vehicleStatus==='connected'&&vehicleId)Object.assign(payload,profileActivityFields(vehicleId,now));
   if(!needsPairing(current,association))alerted.current=undefined;
   void publish({props:payload,foreground:active,connection:current.connectedAt,result:shown=>{
    if(!shown&&alerts&&vehicleId&&AppState.currentState!=='active'&&alerted.current!==vehicleId&&
      needsPairing(bluetoothBridge.getSnapshot(),bluetoothBridge.association(vehicleId))){
     alerted.current=vehicleId;void notifyRejectedPairing(vehicleId);
    }
   }});
  };
  const unsubscribe=bluetoothBridge.subscribe(refresh);
  const lifecycle=AppState.addEventListener('change',refresh);
  refresh();
  return ()=>{stopped=true;unsubscribe();offHardware?.();lifecycle.remove();if(timer)clearTimeout(timer);};
 },[enabled,n.liveActivities,n.unit,profile,vehicles,preferences,inRide,alerts,publish,proximity]);
 useEffect(()=>{
  if(!enabled||!id||!rejected){attempt.current=undefined;return;}
  if(foreground||!preferences.autoReconnect||attempt.current===id)return;
  // A single real refusal opens one bounded approval window. The user must still confirm
  // on the scooter. Never erase keys, run on a timeout or loop after failed approval.
  const timer=setTimeout(()=>{
   if(AppState.currentState==='active'||hasWrongTarget(id))return;
   attempt.current=id;
   void retryRejectedPairing(id,true).catch(()=>{});
  },1200);
  return ()=>clearTimeout(timer);
 },[enabled,id,rejected,foreground,preferences.autoReconnect]);

 useEffect(()=>{
  if(!enabled||!n.liveActivities)return;
  return observeVehicleAction(handleVehicleAction);
 },[enabled,n.liveActivities]);
 useEffect(()=>{
  if(!enabled)return;
  function open(response:Notifications.NotificationResponse|null){
   if(!response)return;
   const {request,date}=response.notification;
   const rejectedId=request.content.data?.rejectedVehicleId;
   if(request.content.categoryIdentifier!=='pairing-rejected'||typeof rejectedId!=='string')return;
   void Notifications.clearLastNotificationResponseAsync();
   if(response.actionIdentifier!=='RETRY_PAIRING'||Math.abs(Date.now()-date)>600000)return;
   void retryRejectedPairing(rejectedId).catch(()=>{});
  }
  const listener=Notifications.addNotificationResponseReceivedListener(open);
  void Notifications.getLastNotificationResponseAsync().then(open).catch(()=>{});
  return ()=>listener.remove();
 },[enabled]);
}

function hasWrongTarget(id:string){
 const current=bluetoothBridge.getSnapshot();
 return !needsPairing(current,bluetoothBridge.association(id))||current.state!=='error';
}

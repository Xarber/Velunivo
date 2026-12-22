// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useReducer,useRef} from 'react';
import {AppState,Platform} from 'react-native';
import * as Notifications from 'expo-notifications';
import {bluetoothBridge} from '../bluetooth/service';
import {useBluetoothPreferences,useBluetoothVehicle} from '../bluetooth/react';
import {activateActivityProfile,profileActivityFields} from './profileActivity';
import {needsPairing,vehicleActivityKey,vehicleActivityProps,vehicleReconnectUntil} from '../core/vehicleActivity';
import {useStore} from './store';
import {notifyRejectedPairing,notifyRideEvent} from './localNotifications';
import {handleRidingPromptLock,retryRejectedPairing} from './ridingPrompt';
import {observeVehicleAction,syncVehicleActivity} from './useNavigationActivity';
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
 const vehicle=profile.id===id?profile:vehicles.find(v=>v.id===id);
 const saved=id?bluetoothBridge.association(id):undefined;
 const rejected=needsPairing(snapshot,saved);
 const alerts=n.localNotifications||(recordingConsent&&n.autoBluetoothRecording);
 const enabled=ready&&associationsReady&&Platform.OS!=='web';
 const last=useRef<{key:string;at:number;foreground:boolean;connection?:number}|null>(null);
 const until=enabled&&!inRide&&n.liveActivities&&preferences.autoReconnect?vehicleReconnectUntil(snapshot):undefined;
 const [expiry,expire]=useReducer(v=>v+1,0);
 useEffect(()=>{
  if(!until||until<=Date.now())return;
  const timer=setTimeout(expire,until-Date.now()+1);
  return ()=>clearTimeout(timer);
 },[until]);
 const attempt=useRef<string|undefined>(undefined);
 const alerted=useRef<string|undefined>(undefined);
 useEffect(()=>{
  if(!enabled)return;
  const now=Date.now();
  const data=n.liveActivities&&vehicle?vehicleActivityProps(snapshot,saved,vehicle,preferences,n.unit,inRide,now):undefined;
  if(data?.vehicleStatus==='connected'&&id)Object.assign(data,profileActivityFields(id,now));
  const key=vehicleActivityKey(data);
  if(!rejected)alerted.current=undefined;
  if(last.current?.key===key&&last.current.foreground===foreground&&last.current.connection===snapshot.connectedAt&&
     (!data||now-last.current.at<15000))return;
  last.current={key,at:now,foreground,connection:snapshot.connectedAt};
  void syncVehicleActivity(data).then(shown=>{
   if(!shown&&alerts&&id&&rejected&&!foreground&&alerted.current!==id&&
     needsPairing(bluetoothBridge.getSnapshot(),bluetoothBridge.association(id))){
    alerted.current=id;void notifyRejectedPairing(id);
   }
  });
 },[enabled,n.liveActivities,n.unit,vehicle,snapshot,saved,preferences,inRide,foreground,id,alerts,rejected,expiry]);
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

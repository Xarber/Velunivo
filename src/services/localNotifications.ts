import {Platform} from 'react-native';
import * as Notifications from 'expo-notifications';
import {t} from '../i18n/core';
/** Opt-in local alerts only. No push tokens or remote notification service. */
export async function requestLocalNotifications(){
 if(Platform.OS==='web')return false;
 if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('ride-events',{name:t('Local ride notifications'),importance:Notifications.AndroidImportance.DEFAULT});
 const permission=await Notifications.requestPermissionsAsync();return permission.granted;
}
const recent=new Map<string,number>(),delivering=new Set<string>();
export async function notifyRideEvent(id:string,title:string,body:string,url='velunivo:///',rejectedVehicleId?:string){
 if(Platform.OS==='web'||delivering.has(id)||Date.now()-(recent.get(id)??0)<60000)return false;
 delivering.add(id);
 try{if(!(await Notifications.getPermissionsAsync()).granted)return false;
 if(rejectedVehicleId)await Notifications.setNotificationCategoryAsync('pairing-rejected',[{identifier:'RETRY_PAIRING',buttonTitle:t('Retry now'),options:{opensAppToForeground:true,isAuthenticationRequired:true}}]);
 if(id==='bluetooth-ride-detected')await Notifications.setNotificationCategoryAsync('ride-detection',[{identifier:'START_RECORDING',buttonTitle:t('Start recording'),options:{opensAppToForeground:true}},{identifier:'SEARCH_DESTINATION',buttonTitle:t('Find destination'),options:{opensAppToForeground:true}}]);await Notifications.scheduleNotificationAsync({content:{title:t(title),body,data:{url,rejectedVehicleId},...(rejectedVehicleId?{categoryIdentifier:'pairing-rejected'}:id==='bluetooth-ride-detected'?{categoryIdentifier:'ride-detection'}:{}),sound:false},trigger:Platform.OS==='android'?{channelId:'ride-events'}:null});recent.set(id,Date.now());if(recent.size>100)recent.delete(recent.keys().next().value!);return true;}catch{/* Never interrupt a ride for an optional notification. */return false;}finally{delivering.delete(id);}
}
export function notifyRejectedPairing(id:string){
 return notifyRideEvent('bluetooth-pairing-rejected',t('Pair again'),t('Pair again. Toggle the headlight once to confirm.'),'velunivo:///scooter',id);
}

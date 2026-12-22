// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppState,Platform} from 'react-native';
import {notifyRideNotice} from './rideNotice';
import {notifyRideEvent} from './localNotifications';
import {t} from '../i18n/core';

export function parkingUncertain(){
  const title='Automatic lock skipped';
  const message='Could not confirm your parking location. Check the scooter and lock it manually if needed.';
  notifyRideNotice({title,message});
  if(Platform.OS==='web'||AppState.currentState==='active')return;
  void AsyncStorage.getItem('navigation-v1').then(raw=>{
    if(raw&&JSON.parse(raw)?.localNotifications===true)
      return notifyRideEvent('parking-uncertain',t(title),t(message));
  }).catch(()=>{});
}

let lastLoss=0;
export function lockNotConfirmed(id:string){
  const now=Date.now();
  if(lastLoss&&now-lastLoss<60000)return;
  lastLoss=now;
  const title='Scooter lock not confirmed';
  const message='Bluetooth disconnected as you walked away. Check the scooter and lock it manually if needed.';
  if(AppState.currentState==='active'){notifyRideNotice({title,message});return;}
  let alerted=false;
  const listener=AppState.addEventListener('change',state=>{
    if(state!=='active')return;
    listener.remove();
    clearTimeout(timer);
    if(!alerted&&Date.now()-now<600000)notifyRideNotice({title,message});
  });
  const timer=setTimeout(()=>listener.remove(),600000);
  void AsyncStorage.getItem('navigation-v1').then(async raw=>{
    if(raw&&JSON.parse(raw)?.localNotifications===true&&AppState.currentState!=='active'){
      alerted=await notifyRideEvent('scooter-lock-unconfirmed',t(title),t(message),'velunivo:///scooter/'+encodeURIComponent(id)+'/controls');
      if(alerted){clearTimeout(timer);listener.remove();}
    }
  }).catch(()=>{});
}

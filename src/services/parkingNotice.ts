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

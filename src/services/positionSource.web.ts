// SPDX-License-Identifier: AGPL-3.0-only
import type * as Location from 'expo-location';
import {browserPosition} from './browserLocationTimestamp';

export {watchLocation as watchPositionAsync} from './watchLocation.web';
export const supportsBackground=async()=>false;

// Expo Location 57 accepts an infinitely old position on the web by default.
// The planner reaches this fallback only when the live fix is missing or stale.
export function getCurrentPositionAsync(_options:Location.LocationOptions,timeoutMs=18000) {
  return new Promise<Location.LocationObject>((resolve,reject)=>{
    const unavailable=()=>reject(new Error('GPS took too long. Try again or choose a start on the map.'));
    if(!navigator.geolocation){unavailable();return;}
    navigator.geolocation.getCurrentPosition(p=>{
      const position=browserPosition(p,Date.now(),15000);
      if(position)resolve(position);
      else unavailable();
    },error=>{
      if(error.code===1)reject(new Error('Allow precise location to use your current position.'));
      else unavailable();
    },{maximumAge:0,enableHighAccuracy:true,timeout:timeoutMs});
  });
}

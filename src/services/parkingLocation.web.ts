// SPDX-License-Identifier: AGPL-3.0-only
import type {LocationObject} from 'expo-location';
import {browserLocationTimestamp} from './browserLocationTimestamp';
import {createParkingCheck} from './vehiclePosition';

export const requestParkingLocation=createParkingCheck(async()=>{
  if(!navigator.geolocation||!navigator.permissions||
    (await navigator.permissions.query({name:'geolocation'})).state!=='granted')return;
  return new Promise<LocationObject|undefined>(resolve=>{
    navigator.geolocation.getCurrentPosition(
      p=>resolve({timestamp:browserLocationTimestamp(p.timestamp),coords:p.coords}),
      ()=>resolve(undefined),{enableHighAccuracy:true,maximumAge:0,timeout:6000});
  });
});

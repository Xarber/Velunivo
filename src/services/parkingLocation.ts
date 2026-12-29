// SPDX-License-Identifier: AGPL-3.0-only
import * as Location from 'expo-location';
import {getCurrentPositionAsync} from './positionSource';
import {Platform} from 'react-native';
import {createParkingCheck,validatedPosition} from './vehiclePosition';

// A location-triggered cold start has no JavaScript fix yet. Core Location
// may still hold the genuine last onboard fix. Keep it private to parking.
export async function savedParkingPosition(){
  if(Platform.OS==='web')return;
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    const point=await Promise.race([
      Location.getLastKnownPositionAsync({maxAge:30000,requiredAccuracy:50}),
      new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),300);}),
    ]);
    if(point)return validatedPosition(point);
  }catch{/* Fall through to the bounded high-accuracy request. */}
  finally{clearTimeout(timer);}
}

// Only use the permission already granted to the app. No permission prompts
// when a ride is ending, especially from a background Bluetooth event.
export const requestParkingLocation=createParkingCheck(async()=>{
  if(!(await Location.getForegroundPermissionsAsync()).granted)return;
  return getCurrentPositionAsync({accuracy:Location.Accuracy.High,mayShowUserSettingsDialog:false},6000);
},6500,2);

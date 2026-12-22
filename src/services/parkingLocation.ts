// SPDX-License-Identifier: AGPL-3.0-only
import * as Location from 'expo-location';
import {createParkingCheck} from './vehiclePosition';

// Only use the permission already granted to the app. No permission prompts
// when a ride is ending, especially from a background Bluetooth event.
export const requestParkingLocation=createParkingCheck(async()=>{
  if(!(await Location.getForegroundPermissionsAsync()).granted)return;
  return Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High,mayShowUserSettingsDialog:false});
});

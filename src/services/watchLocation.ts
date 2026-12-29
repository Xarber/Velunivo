import type * as Location from 'expo-location';
import {watchPositionAsync} from './positionSource';
import {observeVehiclePosition} from './vehiclePosition';
export const watchLocation:typeof Location.watchPositionAsync=(options,receive,error)=>
  watchPositionAsync(options,p=>{observeVehiclePosition(p);receive(p);},error);

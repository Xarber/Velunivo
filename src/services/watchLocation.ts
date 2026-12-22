import * as Location from 'expo-location';
import {observeVehiclePosition} from './vehiclePosition';
export const watchLocation:typeof Location.watchPositionAsync=(options,receive,error)=>
  Location.watchPositionAsync(options,p=>{observeVehiclePosition(p);receive(p);},error);

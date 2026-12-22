import AsyncStorage from '@react-native-async-storage/async-storage';
import { createRideArchive } from '../core/rideArchive';
import {noteEntityEdit} from './entityEdits';
const archive=createRideArchive(AsyncStorage);
export const { liveRecording, recordedRides, persistRide, rideSamples, subscribeRides, exclusiveRideEdit } = archive;

export async function deleteRecordedRide(...args:Parameters<typeof archive.deleteRecordedRide>){
  await archive.deleteRecordedRide(...args);
  await noteEntityEdit('ride:'+args[0].id,true);
}
export async function updateRideLabels(...args:Parameters<typeof archive.updateRideLabels>){
  await archive.updateRideLabels(...args);
  await noteEntityEdit('ride:'+args[0]);
}

export async function saveBatteryUsage(id:string,percent:number|null){const ride=(await archive.recordedRides()).find(r=>r.id===id);await archive.saveBatteryUsage(id,percent);await noteEntityEdit('ride:'+id);if(ride&&percent!==null){const {applyManualBatteryUsage}=await import('./lastBattery');await applyManualBatteryUsage(ride,percent);}}

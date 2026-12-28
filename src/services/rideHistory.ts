import AsyncStorage from '@react-native-async-storage/async-storage';
import { createRideArchive } from '../core/rideArchive';
import {noteEntityEdit} from './entityEdits';
import {noteDataMutation,rideEditEpoch} from './dataChange';
const archive=createRideArchive(AsyncStorage,rideEditEpoch);
// A final checkpoint can complete after the screen closes. Invalidate any
// outstanding ride snapshot even if no label or battery edit was made.
archive.subscribeRides(()=>noteDataMutation('rides'));
export const { readArchivedPace, presentationRides, invalidateRideView, liveRecording, recordedRides, persistRide, rideSamples, subscribeRides, subscribeRideResults, exclusiveRideEdit } = archive;

export async function deleteRecordedRide(...args:Parameters<typeof archive.deleteRecordedRide>){
  await archive.deleteRecordedRide(...args);
  await noteEntityEdit('ride:'+args[0].id,true);
}
export async function updateRideLabels(...args:Parameters<typeof archive.updateRideLabels>){
  await archive.updateRideLabels(...args);
  await noteEntityEdit('ride:'+args[0]);
}

export async function saveBatteryUsage(id:string,percent:number|null){const ride=(await archive.recordedRides()).find(r=>r.id===id);await archive.saveBatteryUsage(id,percent);await noteEntityEdit('ride:'+id);if(ride&&percent!==null){const {applyManualBatteryUsage}=await import('./lastBattery');await applyManualBatteryUsage(ride,percent);}}

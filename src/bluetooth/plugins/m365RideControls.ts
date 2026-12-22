// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {bluetoothBridge} from '../service';
import {defaultM365RideControls,restoreM365RideControls,m365ControlsAvailable,lockReading,M365RideControls,M365_CONTROL_PLUGIN} from './m365ControlPolicy';
import {getProximityStore,savedProximity} from './proximity';
import {nearTrustedStop,resolveTrustedStop,trustedStopStatus} from './proximityPolicy';
import {requestParkingLocation,savedParkingPosition} from '../../services/parkingLocation';
import {parkingUncertain} from '../../services/parkingNotice';
import {restorePlaces} from '../../core/places';
import {recentVehiclePosition} from '../../services/vehiclePosition';
import {isRideLocked,subscribeRideLock} from '../../services/rideLock';
import {diagnostic} from '../../core/diagnosticEvents';
import {notifyRideNotice} from '../../services/rideNotice';
const key=(id:string)=>'m365-ride-controls-v1:'+id;
export const loadM365RideControls=async(id:string)=>restoreM365RideControls(await AsyncStorage.getItem(key(id)));
export const saveM365RideControls=(id:string,p:M365RideControls)=>AsyncStorage.setItem(key(id),JSON.stringify({...defaultM365RideControls,...p}));
const completed=new Set<string>();
/** No queued locks or automatic pairing: late/unsafe actions must be skipped. */
export async function m365RideAction(vehicleId:string,rideId:string,phase:'start'|'finish'){
 const stamp=rideId+':'+phase;if(completed.has(stamp))return;completed.add(stamp);if(completed.size>200)completed.delete(completed.values().next().value!);
 let interrupted=false;
 const unsubscribe=phase==='finish'?subscribeRideLock(()=>{if(isRideLocked())interrupted=true;}):undefined;
 try{
  const p=await loadM365RideControls(vehicleId);if(phase==='finish'&&(interrupted||isRideLocked()))return;if(!(phase==='start'?p.unlockOnStart:p.lockOnFinish))return;
  if(phase==='start'&&completed.has(rideId+':finish'))return;
  if(phase==='start'&&bluetoothBridge.getSnapshot().state!=='connected'&&bluetoothBridge.association(vehicleId)?.pluginId===M365_CONTROL_PLUGIN)await bluetoothBridge.reconnect(vehicleId);
  if(phase==='start'&&completed.has(rideId+':finish'))return;
  const snapshot=bluetoothBridge.getSnapshot();
  if(m365ControlsAvailable(snapshot,vehicleId)&&lockReading(snapshot,Date.now())===(phase==='finish'))return;
  if(!m365ControlsAvailable(snapshot,vehicleId)){notifyRideNotice({title:'Vehicle control skipped',message:'Connect your scooter before trying the manual control.'});return;}
  const association=bluetoothBridge.association(vehicleId);
  const serial=association?.identity.serial;
  const deadline=Date.now()+10000;
  let stillOutside=()=>true;
  const eligible=()=>!interrupted&&Date.now()<=deadline&&bluetoothBridge.association(vehicleId)===association&&
   bluetoothBridge.getSnapshot().connectedAt===snapshot.connectedAt&&stillOutside()&&
   (phase==='finish'?!isRideLocked():!completed.has(rideId+':finish'));
  if(phase==='finish'&&serial){
   const settings=await savedProximity(serial);
   const store=getProximityStore(serial);
   const unchanged=()=>store.get().value===settings&&!store.get().saving;
   stillOutside=unchanged;
   if(settings.trusted.length&&eligible()){
    const places=restorePlaces(await AsyncStorage.getItem('places-v1'));
    const since=snapshot.connectedAt??Infinity;
    const latest=recentVehiclePosition(0)??await savedParkingPosition();
    if(!eligible())return;
    // A reconnect can have occurred after the final GPS fix. A point from
    // before that reconnect may protect a trusted place, never enable a lock.
    const cached=latest&&(latest.timestamp>=since||nearTrustedStop(settings,places,latest,false))?latest:undefined;
    const result=await resolveTrustedStop(settings,places,cached,false,
     accept=>requestParkingLocation(since,accept));
    if(!eligible())return;
    if(result.status==='inside'){diagnostic('airlock','ride-end-trusted');return;}
    if(result.status==='uncertain'){
     if(nearTrustedStop(settings,places,result.position,false)){
      diagnostic('airlock','ride-end-trusted-boundary');
     }else{
      diagnostic('airlock','ride-end-location-unavailable');
      parkingUncertain();
     }
     return;
    }
    stillOutside=()=>{
     const latest=recentVehiclePosition(since);
     const fix=latest&&latest.timestamp>(result.position?.timestamp??0)?latest:result.position;
     return unchanged()&&trustedStopStatus(settings,places,fix,false)==='outside';
    };
   }
  }
  if(eligible())await bluetoothBridge.setLocked(vehicleId,phase==='finish',eligible,true);
 }catch{if(!interrupted)notifyRideNotice({title:'Vehicle control failed',message:'The scooter did not confirm the lock change. Check it before leaving.'});}
 finally{unsubscribe?.();}
}

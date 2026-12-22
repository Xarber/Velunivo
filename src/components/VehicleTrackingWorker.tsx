// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef} from 'react';
import {useStore} from '../services/store';
import {useSampleData} from '../services/sampleData';
import {bluetoothBridge as bridge} from '../bluetooth/service';
import {useBluetoothPreferences} from '../bluetooth/react';
import {createVehiclePublisher,trackedHandle,vehicleObservation} from '../core/vehicleTracking';
import {onVehiclePosition,recentVehiclePosition} from '../services/vehiclePosition';
import {isRideLocked,subscribeRideLock} from '../services/rideLock';
import {subscribeTracking,trackingState,trackingResult} from '../services/trackedPreferences';
import {accountRequest} from '../services/accountSession';

export default function VehicleTrackingWorker(){
  const {vehicles,ready}=useStore();
  const {associationsReady,preferences}=useBluetoothPreferences();
  const sample=useSampleData();
  const latest=useRef(vehicles);
  useEffect(()=>{latest.current=vehicles;},[vehicles]);
  const active=ready&&associationsReady&&!sample.enabled&&!preferences.simulateTelemetry&&
    process.env.EXPO_PUBLIC_CAPTURE_FIXTURES!=='1';
  useEffect(()=>{
    if(!active)return;
    const publishers=new Map<string,ReturnType<typeof createVehiclePublisher>>();
    let session:string|undefined,current:string|undefined,wasRiding=isRideLocked();
    let cachedAccount='',cachedSerial='',cachedPlugin='',cachedHandle:string|undefined;
    function inspect(){
      const state=trackingState();
      if(session!==state.binding||!state.ready){
        publishers.forEach(v=>v.stop());publishers.clear();current=undefined;session=state.binding;
      }
      if(!state.ready||!state.account||!state.binding)return;
      const {binding,account}=state;
      const snap=bridge.getSnapshot(),id=snap.vehicleId;
      const association=id&&snap.state==='connected'?bridge.association(id):undefined;
      const serial=association?.identity.serial;
      if(serial&&association&&(cachedAccount!==account||serial!==cachedSerial||association.pluginId!==cachedPlugin)){
        cachedAccount=account;cachedSerial=serial;cachedPlugin=association.pluginId;
        cachedHandle=trackedHandle(account,association);
      }
      const handle=serial&&!association?.simulated&&!snap.simulated?cachedHandle:undefined;
      if(current&&current!==handle){
        const previous=current,publisher=publishers.get(previous);
        void publisher?.finish().then(()=>{
          if(current!==previous&&publishers.get(previous)===publisher){publisher.stop();publishers.delete(previous);}
        });
      }
      current=handle;
      if(!association||!handle||!state.devices[handle]?.on)return;
      const vehicle=latest.current.find(v=>v.id===id);
      if(!vehicle)return;
      const fix=recentVehiclePosition(snap.connectedAt??Infinity);
      const observation=vehicleObservation(handle,vehicle,association,snap,fix);
      if(!observation)return;
      let publisher=publishers.get(handle);
      if(!publisher){
        publisher=createVehiclePublisher(async(value,signal)=>{
          const allowed=()=>trackingState().binding===binding&&trackingState().devices[handle]?.on&&!signal.aborted;
          if(!allowed())throw new Error('403');
          try{
            const linked=!!trackingState().devices[handle]?.last;
            const response=await accountRequest('tracked-vehicles',{
              method:'POST',signal,headers:{'X-Sync-Binding':binding,'X-Vehicle-Sharing':'enabled',
                'X-Tracked-Link':linked?'existing':'new','Content-Type':'application/json'},
              body:JSON.stringify(value),
            });
            const {at}=await response.json();
            if(!Number.isSafeInteger(at)||at<value.at||at>Date.now()+10000)throw new Error('502');
            if(allowed())await trackingResult(binding,handle,at);
            return at;
          }catch(error){
            if(allowed())await trackingResult(binding,handle,undefined,(error as Error).message);
            throw error;
          }
        });
        publishers.set(handle,publisher);
      }
      void publisher.offer(observation);
    }
    function preferencesChanged(){
      const {devices}=trackingState();
      for(const [handle,publisher] of publishers){
        if(!devices[handle]?.on){publisher.stop();publishers.delete(handle);}
      }
      inspect();
    }
    const off=subscribeTracking(preferencesChanged),offPosition=onVehiclePosition(inspect),offRadio=bridge.subscribe(inspect);
    const offRide=subscribeRideLock(()=>{
      const now=isRideLocked();
      if(wasRiding&&!now&&current)void publishers.get(current)?.finish();
      wasRiding=now;
    });
    inspect();
    return ()=>{off();offPosition();offRadio();offRide();publishers.forEach(v=>v.stop());publishers.clear();};
  },[active]);
  return null;
}

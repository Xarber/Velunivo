// SPDX-License-Identifier: AGPL-3.0-only
import {requireOptionalNativeModule} from 'expo-modules-core';
import {addUserInteractionListener} from 'expo-widgets';
import {diagnostic} from '../core/diagnosticEvents';

interface VehicleHandoff {
  claimVelunivoVehicleAction():Promise<{token:string;target:string;timestamp:string}|null>;
  finishVelunivoVehicleAction(token:string):Promise<void>;
}

export function observeIntent(perform:(target:string,tapped:number)=>Promise<void>){
  const module=requireOptionalNativeModule<VehicleHandoff>('ExpoWidgets');
  if(!module?.claimVelunivoVehicleAction)return ()=>{};
  let active=true;
  async function drain(){
    if(!active)return;
    const action=await module!.claimVelunivoVehicleAction();
    if(!action)return;
    try{
      const tapped=Number(action.timestamp);
      if(!active||!Number.isFinite(tapped)||Math.abs(Date.now()-tapped)>5000)return;
      await perform(action.target,tapped);
    }finally{
      await module!.finishVelunivoVehicleAction(action.token);
    }
  }
  const receive=()=>void drain().catch(()=>diagnostic('bluetooth','activity-handoff-failed'));
  const listener=addUserInteractionListener(event=>{
    if(event.target==='vehicle-action:available'&&
       (event.source==='VelunivoVehicle'||event.source==='VelunivoRidingPrompt'||
        event.source==='VelunivoNavigation'||event.source==='VelunivoRecording'))receive();
  });
  // Covers a cold-start delivery between intent authentication and JS startup.
  receive();
  return ()=>{active=false;listener.remove();};
}

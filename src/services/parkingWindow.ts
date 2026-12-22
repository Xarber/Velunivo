// SPDX-License-Identifier: AGPL-3.0-only
import {requireOptionalNativeModule} from 'expo-modules-core';
import {AppState,Platform} from 'react-native';

type Extension={
  beginParkingCheck?(id:string):Promise<boolean>;
  endParkingCheck?(id:string):Promise<void>;
};
let sequence=0;

// No timer loop or background service. iOS can refuse or expire this short
// assertion. Other platforms keep their existing connected-device policy.
export function beginParkingWindow(report:(event:string)=>void){
  if(Platform.OS!=='ios'||AppState.currentState!=='background')return;
  const native=requireOptionalNativeModule<Extension>('VelunivoRideWake');
  if(!native?.beginParkingCheck||!native.endParkingCheck)return;
  const id=Date.now().toString(36)+'-'+(++sequence);
  const started=native.beginParkingCheck(id).then(granted=>{
    report(granted?'parking-window-granted':'parking-window-unavailable');
    return granted;
  }).catch(()=>false);
  return ()=>{void started.then(granted=>granted?native.endParkingCheck?.(id):undefined).catch(()=>{});};
}

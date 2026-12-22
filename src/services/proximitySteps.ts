// SPDX-License-Identifier: AGPL-3.0-only
import {Platform} from 'react-native';
import {Pedometer} from 'expo-sensors';

export async function allowStepDetection(){
  if(Platform.OS==='web')return false;
  try {
    if(!await Pedometer.isAvailableAsync())return false;
    return (await Pedometer.requestPermissionsAsync()).granted;
  }catch{return false;}
}

// No polling timer or step history. Sample only during an authenticated idle
// connection. No authorization prompt may be generated from a background event.
export function watchWalking(onWalking:(timestamp:number)=>void){
  const start=Date.now();
  let active=true,ready=false,querying=false,lastQuery=0;
  let subscription:ReturnType<typeof Pedometer.watchStepCount>|undefined;
  const init=async()=>{
    if(!await Pedometer.isAvailableAsync()||!(await Pedometer.getPermissionsAsync()).granted||!active)return;
    ready=true;
    if(Platform.OS!=='android')return;
    let previous:number|undefined,at=0;
    subscription=Pedometer.watchStepCount(({steps})=>{
      const now=Date.now();
      if(active&&previous!==undefined&&steps>previous&&steps-previous<=8&&now>=at&&now-at<=3200)onWalking(now);
      previous=steps;at=now;
    });
  };
  void init().catch(()=>{});
  return {
    sample(){
      const now=Date.now();
      if(!active||!ready||Platform.OS!=='ios'||querying||now-start<1000||now-lastQuery<1800)return;
      querying=true;lastQuery=now;
      // iOS doesn't deliver the ordinary step subscription in the background.
      void Pedometer.getStepCountAsync(new Date(Math.max(start,now-4800)),new Date(now))
        .then(({steps})=>{if(active&&steps>=2&&steps<=13&&Date.now()-now<=2200)onWalking(now);})
        .catch(()=>{}).finally(()=>{querying=false;});
    },
    stop(){active=false;subscription?.remove();},
  };
}

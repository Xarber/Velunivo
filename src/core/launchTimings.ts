// SPDX-License-Identifier: AGPL-3.0-only
import {diagnostic} from './diagnosticEvents';

// One integer per milestone, held in memory for this JS runtime only. Never
// accept a route, permission result, coordinates or an arbitrary detail bag.
export type LaunchMilestone =
  | 'storeReady'
  | 'presentationRequested'
  | 'presentationShown'
  | 'dismissRequested'
  | 'dismissFallback'
  | 'dismissed'
  | 'previewRequested'
  | 'permissionReturned'
  | 'watchReady'
  | 'mapReady';

export function launchTimings(now:()=>number,report:(step:LaunchMilestone,ms:number)=>void){
  const origin=now();
  const elapsed:Partial<Record<LaunchMilestone,number>>={};
  return {
    mark(step:LaunchMilestone){
      if(elapsed[step]!==undefined)return;
      const ms=Math.max(0,Math.round(now()-origin));
      if(!Number.isFinite(ms))return;
      elapsed[step]=ms;
      report(step,ms);
    },
    snapshot:()=>({...elapsed}),
  };
}

export const launchClock=launchTimings(
  ()=>typeof performance!=='undefined'?performance.now():Date.now(),
  (step,elapsedMs)=>diagnostic('performance','first-launch-step',{step,elapsedMs})
);

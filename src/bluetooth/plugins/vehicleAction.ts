// SPDX-License-Identifier: AGPL-3.0-only
import type {BluetoothVehicleBridge} from '../bridge';
import {m365ControlsAvailable,lockReading,lockSpeedAllowed,LOCK_SPEED_HINT} from './m365ControlPolicy';
type Bridge=Pick<BluetoothVehicleBridge,'getSnapshot'|'verifiedM365'|'setLocked'>;
const failed='Vehicle lock state could not be verified.';

/** Only the authenticated native action handler can enter this path. A tap
 * represents an absolute target, never a toggle against a stale image. */
export function createVehicleAction(bridge:Bridge,riding:()=>boolean,unlockAllowed:(id:string)=>boolean=()=>true){
  let pending:Promise<void>|undefined;
  async function apply(target:string,tapped:number){
    const match=/^ride-prompt:(lock|unlock):(.+)$/.exec(target);
    if(!match)throw new Error(failed);
    const id=decodeURIComponent(match[2]),lock=match[1]==='lock';
    const initial=bridge.getSnapshot(),session=bridge.verifiedM365(id);
    const current=()=>(lock||unlockAllowed(id))&&!riding()&&Date.now()>=tapped-1000&&Date.now()-tapped<8500&&
      !!session&&session===bridge.verifiedM365(id)&&initial.connectedAt===bridge.getSnapshot().connectedAt&&
      m365ControlsAvailable(bridge.getSnapshot(),id);
    if(!current())throw new Error(failed);
    // A previous sample still counts while it is recent. Probe after a
    // suspension, not on every tap. The absolute target is verified afterward.
    if(lockReading(initial)===undefined||!lockSpeedAllowed(initial,Date.now(),lock)){
      if(!session?.refreshTelemetry)throw new Error(failed);
      await session.refreshTelemetry();
    }
    const refreshed=bridge.getSnapshot(),actual=lockReading(refreshed);
    if(!current()||actual===undefined)throw new Error(failed);
    if(actual===lock)return;
    if(!lockSpeedAllowed(refreshed,Date.now(),lock))throw new Error(LOCK_SPEED_HINT);
    await bridge.setLocked(id,lock,current);
    if(lockReading(bridge.getSnapshot())!==lock)throw new Error(failed);
  }
  return (target:string,tapped=Date.now())=>{
    if(pending)return Promise.reject(new Error(failed));
    pending=apply(target,tapped).finally(()=>{pending=undefined;});
    return pending;
  };
}

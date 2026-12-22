// SPDX-License-Identifier: AGPL-3.0-only
import type {BluetoothVehicleBridge} from '../bridge';
import {m365ControlsAvailable,lockReading,lockSpeedAllowed,LOCK_SPEED_HINT} from './m365ControlPolicy';
type Bridge=Pick<BluetoothVehicleBridge,'getSnapshot'|'verifiedM365'|'setLocked'>;
const failed='Vehicle lock state could not be verified.';

/** Only the authenticated native action handler can enter this path. A tap
 * represents an absolute target, never a toggle against a stale image. */
export function createVehicleAction(bridge:Bridge,riding:()=>boolean){
  let pending:Promise<void>|undefined;
  async function apply(target:string,tapped:number){
    const match=/^ride-prompt:(lock|unlock):(.+)$/.exec(target);
    if(!match)throw new Error(failed);
    const id=decodeURIComponent(match[2]),lock=match[1]==='lock';
    const initial=bridge.getSnapshot(),session=bridge.verifiedM365(id);
    const current=()=>!riding()&&Date.now()>=tapped-1000&&Date.now()-tapped<8500&&
      !!session&&session===bridge.verifiedM365(id)&&initial.connectedAt===bridge.getSnapshot().connectedAt&&
      m365ControlsAvailable(bridge.getSnapshot(),id);
    if(!current())throw new Error(failed);
    // Refresh on every lock-screen tap. The last render may predate a long
    // suspension, or a button press on the dashboard.
    if(!session?.refreshTelemetry)throw new Error(failed);
    const started=Date.now();
    await session.refreshTelemetry();
    const refreshed=bridge.getSnapshot(),actual=lockReading(refreshed);
    if(!current()||actual===undefined||refreshed.extensions.locked.timestamp<started||
       (refreshed.fields.speed?.timestamp??0)<started)throw new Error(failed);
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

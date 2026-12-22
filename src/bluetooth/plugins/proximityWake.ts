// SPDX-License-Identifier: AGPL-3.0-only
import type {BluetoothVehicleBridge} from '../bridge';
import {M365_CONTROL_PLUGIN} from './m365ControlPolicy';
import type {ProximitySettings} from './proximityPolicy';

type Options={
  vehicle():Promise<string|undefined>;
  preferences(serial:string):Promise<ProximitySettings>;
  background():boolean;
  report(event:string):void;
};

/** A relaunch can deliver an iOS location or restoration event before any
 * component mounts. Share the normal central, credentials and reconnect lease.
 * The UI takes ownership once its own lease is installed. */
export function createProximityWake(
  bridge:Pick<BluetoothVehicleBridge,'ensureInitialized'|'association'|'acquire'|'getSnapshot'|'autoReconnect'>,
  options:Options,
){
  let pending:Promise<void>|undefined;
  let owned=false;
  let release:(()=>void)|undefined;
  const enabled=()=>!owned&&options.background()&&bridge.autoReconnect;
  async function restore(){
    if(!enabled()||release)return;
    const id=await options.vehicle();
    if(!id||!enabled())return;
    await bridge.ensureInitialized();
    const saved=bridge.association(id);
    if(!saved||saved.simulated||saved.pluginId!==M365_CONTROL_PLUGIN||!saved.identity.serial)return;
    const prefs=await options.preferences(saved.identity.serial);
    const snapshot=bridge.getSnapshot();
    if(!enabled()||bridge.association(id)!==saved||!(prefs.lockFar||prefs.unlockNear)||
      snapshot.simulated||snapshot.state==='scanning'||snapshot.rePairRequired||
      (snapshot.vehicleId&&snapshot.vehicleId!==id))return;
    release=bridge.acquire(id);
    options.report('background-lease');
  }
  return {
    resume(){
      pending??=restore().catch(()=>options.report('background-storage-unavailable'))
        .finally(()=>{pending=undefined;});
      return pending;
    },
    adopt(){
      owned=true;
      release?.();release=undefined;
    },
  };
}

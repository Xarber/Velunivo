// SPDX-License-Identifier: AGPL-3.0-only
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex,utf8ToBytes} from '@noble/hashes/utils.js';
import type {Association,BridgeSnapshot} from '../bluetooth/types';
import type {Position} from '../bluetooth/plugins/proximityPolicy';
import {freshReading} from '../bluetooth/telemetry';
import {canPairVehicle} from '../bluetooth/policy';
import {distance} from './geo';
import {remainingVehicleKm} from './vehicleActivity';
import type {Vehicle} from './types';
import type {VehicleObservation} from '../../server/shared/trackedVehicle';

export function trackedHandle(account:string,a?:Association){
  if(!account||!a||a.simulated||!canPairVehicle(a.vehicleId)||!a.identity.serial?.trim())return;
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify(['velunivo:tracked:v1',account,a.pluginId,a.identity.serial]))));
}

export function vehicleObservation(
  handle:string,v:Vehicle,a:Association,s:BridgeSnapshot,fix?:Position,now=Date.now(),
):VehicleObservation|undefined{
  const start=s.connectedAt;
  if(!fix||!start||!handle||v.id!==a.vehicleId||!canPairVehicle(v.id)||a.simulated||s.simulated||
    !a.identity.serial||s.state!=='connected'||s.vehicleId!==v.id||s.pluginId!==a.pluginId||
    s.device?.id!==a.device.id||!v.name.trim()||!(fix.timestamp>=start&&fix.timestamp<=now&&now-fix.timestamp<=30000)||
    !(fix.accuracy>0&&fix.accuracy<=50))return;
  const [longitude,latitude]=fix.coordinate;
  if(!(Math.abs(latitude)<=90&&Math.abs(longitude)<=180))return;
  function measured(metric:'batteryPercent'|'odometer'|'speed'){
    const r=freshReading(s.fields,metric,now);
    if(!r||r.source!=='vehicle'||r.timestamp<start!||r.timestamp>now||typeof r.value!=='number'||
      !Number.isFinite(r.value)||r.value<0)return;
    return r.value;
  }
  const percent=measured('batteryPercent'),meters=measured('odometer');
  if(percent===undefined&&meters===undefined&&measured('speed')===undefined)return;
  const battery=percent!==undefined&&percent<=100?Math.round(percent):undefined;
  const estimated=remainingVehicleKm(v,battery);
  const round=(n:number)=>Math.round(n*10)/10;
  return {
    handle,name:v.name.trim().slice(0,100),at:Math.floor(fix.timestamp),latitude,longitude,
    accuracy:Math.ceil(fix.accuracy),battery,
    rangeKm:estimated!==undefined&&estimated<=10000?round(estimated):undefined,
    odometerKm:meters!==undefined?round(meters/1000):undefined,
  };
}

export function changedVehicle(previous:VehicleObservation|undefined,next:VehicleObservation,finish=false){
  if(!previous||previous.handle!==next.handle)return true;
  if(next.at<=previous.at||(!finish&&next.at-previous.at<300000))return false;
  return (next.battery!==undefined&&next.battery!==previous.battery)||next.name!==previous.name||
    distance([previous.longitude,previous.latitude],[next.longitude,next.latitude])>
      Math.max(finish?10:50,next.accuracy,previous.accuracy);
}

type Writer=(observation:VehicleObservation,signal:AbortSignal)=>Promise<number>;
/** Only one unsent reading is held per connected scooter, in RAM. If a
 * disconnection happens during an upload, flush the last point afterwards. */
export function createVehiclePublisher(send:Writer,now=Date.now){
  let last:VehicleObservation|undefined,latest:VehicleObservation|undefined;
  let flight:Promise<void>|undefined;
  let finish=false,blocked=false,after=0;
  const controller=new AbortController();
  async function flush(){
    if(blocked||!latest||now()-latest.at>120000||controller.signal.aborted||now()<after||
      !changedVehicle(last,latest,finish))return;
    if(flight)return flight;
    const value=latest;
    finish=false;
    flight=send(value,controller.signal).then(at=>{
      if(!controller.signal.aborted)last={...value,at:Math.max(at,value.at)};
    },error=>{
      blocked=['401','403','410'].includes((error as Error).message);
      after=now()+30000;
    }).finally(()=>{
      flight=undefined;
      if(finish)void flush();
    });
    return flight;
  }
  return {
    offer(value:VehicleObservation){
      if(controller.signal.aborted||latest&&value.at<latest.at)return;
      latest=value;
      return flush();
    },
    async finish(){
      finish=true;
      await flush();
      // A final fix may have been queued behind the first request.
      if(flight)await flight;
    },
    stop(){controller.abort();last=latest=undefined;},
  };
}

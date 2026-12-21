// SPDX-License-Identifier: AGPL-3.0-only
// Research probe only. Keep the vehicle data subscription alive for the lifetime
// of a connection so sequential requests do not race stop/start operations.
import type {BLELink} from '../../src/bluetooth/types';
import {NUS, RX} from '../../src/bluetooth/plugins/m365Packets';

type Subscriber = {receive:(bytes:Uint8Array)=>void; error:(error:Error)=>void};

export function retainVehicleNotifications(link:BLELink):BLELink {
  const listeners = new Set<Subscriber>();
  let stopUnderlying:(()=>void)|undefined;
  let failure:Error|undefined;
  let closed=false;
  const stop = () => {if(closed)return;closed=true;stopUnderlying?.();listeners.clear();};
  const stopDisconnect=link.onDisconnect(stop);
  return {
    device:link.device,
    hasCharacteristic:(service,characteristic)=>link.hasCharacteristic(service,characteristic),
    write:(service,characteristic,bytes)=>link.write(service,characteristic,bytes),
    monitor(service,characteristic,receive,error){
      if(service!==NUS || characteristic!==RX)return link.monitor(service,characteristic,receive,error);
      if(closed){queueMicrotask(()=>error(new Error('Bluetooth session closed')));return ()=>{};}
      if(failure){queueMicrotask(()=>error(failure!));return ()=>{};}
      const subscriber={receive,error};listeners.add(subscriber);
      if(!stopUnderlying)stopUnderlying=link.monitor(service,characteristic,bytes=>{
        for(const entry of [...listeners])entry.receive(bytes.slice());
      },err=>{failure=err;for(const entry of [...listeners])entry.error(err);});
      return ()=>{listeners.delete(subscriber);};
    },
    onDisconnect:listener=>link.onDisconnect(listener),
    async disconnect(){stopDisconnect();stop();await link.disconnect();},
    readRSSI:()=>link.readRSSI(),
  };
}

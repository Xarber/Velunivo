// SPDX-License-Identifier: AGPL-3.0-only
import type {SavedPlace} from '../../core/places';
import type {BluetoothVehicleBridge} from '../bridge';
import {lockSpeedAllowed} from './m365ControlPolicy';
import {canAct,isTrustedStop,Position,ProximityDetector,ProximitySettings,signalReading} from './proximityPolicy';

type Entry={value:ProximitySettings;ready:boolean;saving:boolean};
type Store={
  get():Entry;
  load():Promise<void>;
  subscribe(listener:()=>void):()=>void;
};
type Options={
  store(serial:string):Store;
  riding():boolean;
  onRideChange(listener:()=>void):()=>void;
  position(since:number):Position|undefined;
  places():Promise<readonly SavedPlace[]>;
  failed():void;
  report(event:string):void;
  signal?(timestamp:number):void;
};

/** One observer per bridge. It runs on telemetry delivery, even in a headless
 * location task. No UI, interval, scan, GPS subscription or wake lock needed. */
export function installProximityMonitor(
  bridge:Pick<BluetoothVehicleBridge,'subscribe'|'getSnapshot'|'verifiedM365'|'setLocked'>,
  options:Options,
){
  let current:ReturnType<typeof bind>|undefined;
  function bind(id:string,session:NonNullable<ReturnType<typeof bridge.verifiedM365>>,serial:string){
    const store=options.store(serial);
    const detector=new ProximityDetector();
    let live=true,busy=false,started=false,parked:Position|undefined;
    let state:Entry|undefined;
    let hasSignal=false,epoch=0;
    function inspect(){
      if(!live)return;
      const next=store.get();
      const enabled=next.ready&&!next.saving&&!options.riding()&&(next.value.lockFar||next.value.unlockNear);
      if(next!==state||enabled!==started){
        epoch++;parked=undefined;hasSignal=false;detector.reset();state=next;
        if(enabled!==started){
          started=enabled;
          session.setProximityMonitoring?.(enabled);
          options.report(enabled?'monitoring':'paused');
        }
      }
      if(!started||busy)return;
      const snapshot=bridge.getSnapshot();
      const signal=signalReading(snapshot,id,Date.now(),3500);
      if(signal)options.signal?.(signal.timestamp);
      if(!signal&&hasSignal){hasSignal=false;options.report('signal-unavailable');}
      if(signal&&!hasSignal){hasSignal=true;options.report('fresh-signal');}
      if(!signal||!lockSpeedAllowed(snapshot))parked=undefined;
      else if(signal.value>=-74)parked=options.position(snapshot.connectedAt??Infinity)??parked;
      const action=detector.observe(snapshot,id);
      if(!action||!(action==='lock'?next.value.lockFar:next.value.unlockNear))return;
      // Guard again after disk access, on the serialized command queue and
      // immediately before the write, after the scooter's own speed check.
      const connection=snapshot.connectedAt,requestedAtEpoch=epoch;
      const valid=()=>live&&epoch===requestedAtEpoch&&started&&store.get()===next&&!options.riding()&&
        bridge.verifiedM365(id)===session&&bridge.getSnapshot().connectedAt===connection&&
        canAct(bridge.getSnapshot(),id,action);
      if(!valid())return;
      busy=true;
      void (async()=>{
        const checkPlaces=action==='lock'&&next.value.trusted.some(t=>t.proximity);
        const places=checkPlaces?await options.places():[];
        const eligible=()=>{
          if(!valid())return false;
          const position=parked&&Date.now()-parked.timestamp<=30000?parked:options.position(connection??Infinity);
          return !checkPlaces||!isTrustedStop(next.value,places,position,true);
        };
        if(!eligible()){options.report('skipped');return;}
        await bridge.setLocked(id,action==='lock',eligible);
        options.report(action+'-confirmed');
      })().catch(()=>{
        if(live&&epoch===requestedAtEpoch){options.report('command-failed');options.failed();}
      }).finally(()=>{busy=false;});
    }
    const unsubscribe=store.subscribe(inspect);
    void store.load().catch(()=>options.report('preferences-unavailable'));
    return {id,session,inspect,stop(){
      live=false;unsubscribe();
      if(started)session.setProximityMonitoring?.(false);
    }};
  }
  function update(){
    const id=bridge.getSnapshot().vehicleId;
    const session=id?bridge.verifiedM365(id):undefined;
    if(current&&(current.id!==id||current.session!==session)){
      current.stop();current=undefined;
    }
    if(!current&&id&&session?.setProximityMonitoring&&session.identity.serial){
      current=bind(id,session,session.identity.serial);
    }
    current?.inspect();
  }
  const off=bridge.subscribe(update),offRide=options.onRideChange(update);
  update();
  return ()=>{off();offRide();current?.stop();current=undefined;};
}

/** RSSI is optional. A missing CoreBluetooth callback must not hold up the
 * next speed, lock-state or battery read. Late responses are discarded. */
export async function boundedSignal(read:()=>Promise<number|null>,cancel:()=>void,timeout=1400){
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    return await Promise.race([read(),new Promise<null>(resolve=>{
      timer=setTimeout(()=>{resolve(null);cancel();},timeout);
    })]);
  }catch{return null;}
  finally{clearTimeout(timer);}
}

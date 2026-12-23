// SPDX-License-Identifier: AGPL-3.0-only
import type {SavedPlace} from '../../core/places';
import type {BluetoothVehicleBridge} from '../bridge';
import {lockReading,lockSpeedAllowed,speedExpiry} from './m365ControlPolicy';
import {canAct,nearTrustedStop,resolveTrustedStop,trustedStopStatus,Position,ProximityDetector,ProximitySettings,signalReading,SIGNAL_WINDOW} from './proximityPolicy';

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
  refreshPosition?(since:number,accept?:(position:Position)=>boolean):Promise<Position|undefined>;
  uncertain?():void;
  walking?(since:number,now:number):boolean;
  steps?(observe:(time:number)=>void):{sample():void;stop():void};
  lostUnlocked?(id:string):void;
  failed():void;
  report(event:string):void;
  signal?(timestamp:number):void;
  onWake?(listener:(reason:'background'|'location'|'restore'|'active')=>void):()=>void;
  foreground?():boolean;
  background?():boolean;
  beginWindow?():(()=>void)|undefined;
};

/** One observer per bridge. It runs on telemetry delivery, even in a headless
 * location task. No UI, polling interval, scan or new GPS subscription. */
export function installProximityMonitor(
  bridge:Pick<BluetoothVehicleBridge,'subscribe'|'getSnapshot'|'verifiedM365'|'setLocked'>&
    Partial<Pick<BluetoothVehicleBridge,'onUnexpectedLoss'>>,
  options:Options,
){
  let current:ReturnType<typeof bind>|undefined;
  function bind(id:string,session:NonNullable<ReturnType<typeof bridge.verifiedM365>>,serial:string){
    const store=options.store(serial);
    let detector=new ProximityDetector();
    let live=true,busy=false,started=false,parked:Position|undefined;
    let state:Entry|undefined;
    let hasSignal=false,epoch=0,lastProbe=0,probing=false;
    let steps:ReturnType<NonNullable<Options['steps']>>|undefined;
    let walkingAt=0,departureAt=0,observed=0,lastSignal=0;
    let samplingEligible=false,lastBurst=0,lastCallback=-Infinity;
    let finishWindow:(()=>void)|undefined,windowAt=-Infinity;
    function endWindow(){finishWindow?.();finishWindow=undefined;}
    function protectCheck(now:number){
      if(now-windowAt<30000||!options.beginWindow)return;
      endWindow();
      finishWindow=options.beginWindow();
      if(finishWindow)windowAt=now;
    }
    const offLoss=bridge.onUnexpectedLoss?.(()=>{
      const now=Date.now(),snapshot=bridge.getSnapshot(),entry=store.get();
      const lastKnown=lockReading(snapshot,now);
      if(!options.lostUnlocked||!started||!live||entry!==state||!entry.value.lockFar||
         options.riding()||lastKnown===true||bridge.verifiedM365(id)!==session||
         !departureAt||now<departureAt||now-departureAt>15000)return;
      // Capture the parking evidence here. No fresh fix from a walking phone
      // after disconnection can tell us where the scooter actually was.
      const last=parked??options.position(snapshot.connectedAt??Infinity);
      departureAt=0;
      const warn=()=>{
        if(options.riding()||store.get()!==entry)return;
        const current=bridge.getSnapshot();
        if(current.vehicleId===id&&lockReading(current)===true)return;
        options.report('departed-without-lock');options.lostUnlocked?.(id);
      };
      if(!entry.value.trusted.length){warn();return;}
      void options.places().then(places=>{
        if(trustedStopStatus(entry.value,places,last,false,now)!=='inside')warn();
      }).catch(warn);
    });
    function inspect(){
      if(!live)return;
      const next=store.get();
      const enabled=next.ready&&!next.saving&&!options.riding()&&(next.value.lockFar||next.value.unlockNear);
      if(next!==state||enabled!==started){
        endWindow();epoch++;parked=undefined;hasSignal=false;detector=new ProximityDetector(next.value);state=next;
        steps?.stop();steps=undefined;
        walkingAt=departureAt=observed=lastSignal=0;
        if(samplingEligible)session.setDepartureSampling?.(false);
        samplingEligible=false;lastBurst=0;lastCallback=-Infinity;
        if(enabled&&next.value.steps){
          const generation=epoch;
          steps=options.steps?.(timestamp=>{
            if(!live||epoch!==generation||!started)return;
            walkingAt=timestamp;
            if(next.value.lockFar&&lockReading(bridge.getSnapshot())===false)
              queueMicrotask(()=>{if(live&&generation===epoch)inspect();});
          });
        }
        if(enabled!==started){
          started=enabled;
          session.setProximityMonitoring?.(enabled);
          options.report(enabled?'monitoring':'paused');
        }
      }
      if(!started)return;
      const snapshot=bridge.getSnapshot();
      const now=Date.now();
      if(lockReading(snapshot,now)===true)departureAt=0;
      if(busy)return;
      const signal=signalReading(snapshot,id,now,SIGNAL_WINDOW);
      // A characteristic notification can be the first event after iOS
      // suspended the app. A restored session can also arrive before its
      // settings loaded. Both need an RSSI sample without waiting for a timer.
      const resumed=now-lastCallback>=SIGNAL_WINDOW;
      lastCallback=now;
      if(!signal&&resumed&&options.background?.()){
        void session.requestProximitySample?.().catch(()=>options.report('signal-unavailable'));
        if(bridge.getSnapshot()!==snapshot)return;
      }
      if(signal)options.signal?.(signal.timestamp);
      if(!signal&&hasSignal){hasSignal=false;options.report('signal-unavailable');}
      if(signal&&!hasSignal){hasSignal=true;options.report('fresh-signal');}
      // Core Bluetooth can wake us on a radio event before JS timers run.
      // One probe refreshes the session. A missing reply never permits a write.
      if(signal&&session.refreshTelemetry&&!probing&&now-lastProbe>=5000&&
        ((speedExpiry(snapshot)??0)<now||lockReading(snapshot,now)===undefined)){
        probing=true;lastProbe=now;
        void session.refreshTelemetry().catch(()=>options.report('speed-unavailable')).finally(()=>{probing=false;});
        // A transport can publish refreshed readings in the same callback.
        // Never overwrite that newer decision with this stale snapshot.
        if(bridge.getSnapshot()!==snapshot)return;
      }
      const since=snapshot.connectedAt??Infinity;
      const walking=(walkingAt>=since&&walkingAt<=now&&now-walkingAt<4500)||!!options.walking?.(since,now);
      const lowSpeed=lockSpeedAllowed(snapshot,now,true,true);
      const eligible=next.value.lockFar&&snapshot.controlLimits!==null&&lowSpeed&&lockReading(snapshot,now)===false;
      const dropping=signal&&signal.timestamp>observed&&lastSignal<0&&lastSignal>=-74&&
        signal.value<=lastSignal-4;
      if(eligible&&(!samplingEligible||(dropping&&now-lastBurst>=16000))){
        session.setDepartureSampling?.(true);
        lastBurst=now;
        protectCheck(now);
      }else if(!eligible&&samplingEligible){
        session.setDepartureSampling?.(false);
        endWindow();
      }
      samplingEligible=eligible;
      if(signal&&signal.timestamp>observed){
        // Ask iOS only when the radio is changing or a newly connected
        // scooter is very close. Never block BLE waiting for a motion result.
        if(Math.abs(signal.value-lastSignal)>=3||now-since<12000)steps?.sample();
        lastSignal=signal.value;observed=signal.timestamp;
      }
      if(!lowSpeed){
        if(snapshot.fields.speed&&(speedExpiry(snapshot)??0)>=now){parked=undefined;departureAt=0;}
      }else if(signal&&signal.value>=-65&&!walking){
        parked=options.position(since)??parked;departureAt=0;
      }
      const canUnlock=()=>!next.value.foregroundUnlock||options.foreground?.()===true;
      const action=detector.observe(snapshot,id,now,walking,canUnlock());
      if(detector.leftUnlocked(now))departureAt=now;
      const early=detector.walkingDeparture,limits=detector.limits;
      if(!action||!(action==='lock'?next.value.lockFar:next.value.unlockNear))return;
      // Guard again after disk access, on the serialized command queue and
      // immediately before the write, after the scooter's own speed check.
      const connection=snapshot.connectedAt,requestedAtEpoch=epoch;
      const valid=()=>live&&epoch===requestedAtEpoch&&started&&store.get()===next&&!options.riding()&&
        (action==='lock'||canUnlock())&&
        bridge.verifiedM365(id)===session&&bridge.getSnapshot().connectedAt===connection&&
        canAct(bridge.getSnapshot(),id,action,Date.now(),early,limits);
      if(!valid())return;
      if(action==='lock')protectCheck(now);
      busy=true;
      void (async()=>{
        const checkPlaces=action==='lock'&&next.value.trusted.some(t=>t.proximity);
        const places=checkPlaces?await options.places():[];
        let stillOutside=()=>true;
        if(checkPlaces){
          if(!valid())return;
          const since=connection??Infinity;
          // Prefer the point measured while the phone was still by the scooter.
          const check=await resolveTrustedStop(next.value,places,parked??options.position(since),true,
            async accept=>options.refreshPosition?.(since,accept));
          if(!valid()){options.report('skipped');return;}
          if(check.status!=='outside'){
            if(check.status==='uncertain'&&!nearTrustedStop(next.value,places,check.position,true))options.uncertain?.();
            options.report('skipped');return;
          }
          stillOutside=()=>trustedStopStatus(next.value,places,check.position,true)==='outside';
        }
        const eligible=()=>valid()&&stillOutside();
        if(!eligible()){options.report('skipped');return;}
        await bridge.setLocked(id,action==='lock',eligible,true);
        if(action==='lock')departureAt=0;
        options.report(action+'-confirmed');
      })().catch(()=>{
        if(live&&epoch===requestedAtEpoch){options.report('command-failed');options.failed();}
      }).finally(()=>{busy=false;if(epoch===requestedAtEpoch)endWindow();});
    }
    const offWake=options.onWake?.(reason=>{
      if(reason==='active'){
        endWindow();
        if(started&&state?.value.foregroundUnlock&&lockReading(bridge.getSnapshot())===true){
          void session.requestProximitySample?.().catch(()=>options.report('signal-unavailable'));
        }
        return;
      }
      if(!live||!started||busy||options.riding()||store.get()!==state||
         bridge.verifiedM365(id)!==session)return;
      // Do not wait for a suspended JS timer. Reuse this session's RSSI
      // request, including its cadence guard and in-flight de-duplication.
      if(reason==='background'&&samplingEligible){
        session.setDepartureSampling?.(true);
        protectCheck(Date.now());
      }
      void session.requestProximitySample?.().catch(()=>options.report('signal-unavailable'));
    });
    const unsubscribe=store.subscribe(inspect);
    void store.load().catch(()=>options.report('preferences-unavailable'));
    return {id,session,inspect,stop(){
      live=false;unsubscribe();offLoss?.();offWake?.();endWindow();steps?.stop();
      if(samplingEligible)session.setDepartureSampling?.(false);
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

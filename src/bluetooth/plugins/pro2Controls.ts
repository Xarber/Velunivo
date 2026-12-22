// SPDX-License-Identifier: AGPL-3.0-only
import {extendedRange,validLimit,withinStationarySpeed} from './stationaryLimits';
import {belowWheelLimit,DEFAULT_WHEEL_LIMIT_KMH} from './shfwPreferences';
import {decodeRead} from './m365Packets';
import {confirmedCaps, Limits, MODES, profileNumber, ProfileNumber, PROFILES, SHFW, SpeedMode, validDiameter} from './pro2ShfwLayout';

type Action = 'inspect' | 'profile' | 'speed' | 'wheel' | 'lights' | 'restore';
export type LightResult = 'released' | 'preserved' | 'restored';
export interface ShfwState {
  status: 'checking' | 'ready' | 'unsupported' | 'unavailable';
  active?: ProfileNumber;
  checkedAt?: number;
  verifiedLayout?: boolean;
  diameter?: number;
  limits?: readonly Limits[];
  busy?: Action;
  error?: string;
  recovery?: boolean;
  lightResult?: LightResult;
}

// The bridge supplies this only on an authenticated, identified and associated Pro 2.
// No raw address or transport comes back out through the public controller.
export interface ShfwStorage {
  get(serial:string): Promise<string|null>;
  set(serial:string, record:string): Promise<void>;
  remove(serial:string): Promise<void>;
}
export interface Pro2Transport {
  serial: string;
  storage: ShfwStorage;
  connected(): boolean;
  serialize<T>(task:()=>Promise<T>): Promise<T>;
  readOrdinary(target:number, register:number, size:number): Promise<Uint8Array>;
  request(body:Uint8Array, matches:(reply:Uint8Array)=>boolean): Promise<Uint8Array>;
  send(body:Uint8Array): Promise<void>;
  profileUpdated(profile:ProfileNumber): void;
  wait(ms:number): Promise<void>;
}

class ControlError extends Error {}
function requireState(ok: unknown, message:string): asserts ok {
  if (!ok) throw new ControlError(message);
}
const unknownResult = 'Change unconfirmed. Refresh before trying again.';
const changed = 'The scooter setting changed. Refresh and review it first.';
const interrupted = 'Light preference needs recovery. Reconnect and check the scooter.';
const stopped = 'Stop and unplug the scooter before changing settings.';
const closed = 'Reconnect the scooter and try again.';
const busy = 'Wait for the current scooter command to finish.';
const freshness = 30_000;
const lightDuration = 1500;
const recoveryWindow = 10 * 60_000;

type PendingLight = {profile: ProfileNumber; before: number; at: number};
function parsePending(raw:string): PendingLight {
  let value: Partial<PendingLight> | undefined;
  try { value = JSON.parse(raw); } catch { /* Treat unknown journals as unsafe. */ }
  requireState(value && profileNumber(value.profile) && typeof value.before === 'number' &&
    Number.isInteger(value.before) && value.before >= 0 && value.before < 65535 &&
    (value.before & SHFW.alwaysOn) === 0 && typeof value.at === 'number' && Number.isSafeInteger(value.at), interrupted);
  return {profile: value.profile, before: value.before, at: value.at};
}

export function createPro2Controls(io:Pro2Transport) {
  let state: ShfwState = {status:'checking'};
  let started = false, polling = false, lastPoll = 0;
  let retryAfter=0,misses=0;
  const deferRead=()=>{
    retryAfter=Date.now()+Math.min(30000,1000*2**Math.min(misses++,5));
  };
  const recovered=()=>{misses=0;retryAfter=0;};
  const listeners = new Set<()=>void>();
  const update = (patch:Partial<ShfwState>) => {
    state = {...state,...patch};
    listeners.forEach(fn=>fn());
  };
  const online = () => requireState(io.connected(), closed);
  async function words(address:number, count=1) {
    online();
    const length = count * 2;
    const matches = (b:Uint8Array) => b.length === length+3 && b[0] === 0x23 && b[1] === 0x31 && b[2] === address;
    const reply = await io.request(Uint8Array.of(0x20,0x31,address,length,0),matches);
    online();
    requireState(matches(reply), unknownResult);
    return Array.from({length:count}, (_,i)=>reply[3+i*2] | (reply[4+i*2]<<8));
  }
  const word = async (address:number) => (await words(address))[0];
  async function firmware() {
    const matches = (await word(0)) === SHFW.signature && (await words(SHFW.versionWord,3)).join('.') === SHFW.version;
    if (!matches) {
      update({status:'unsupported', verifiedLayout:false, active:undefined, checkedAt:undefined, limits:undefined, diameter:undefined});
      throw new ControlError('These controls require a Xiaomi Pro 2 running SHFW 3.12.4.');
    }
  }
  function observedProfile(profile:number) {
    requireState(profileNumber(profile), unknownResult);
    io.profileUpdated(profile);
    lastPoll = Date.now();
    update({active:profile,checkedAt:lastPoll});
    return profile;
  }
  async function active() {
    return observedProfile(await word(SHFW.active));
  }
  async function wheel() {
    const diameter = (await word(SHFW.wheel)) / 10;
    update({diameter:validDiameter(diameter) ? diameter : undefined});
  }
  async function speeds() {
    const limits: Limits[] = [];
    for (const profile of PROFILES) {
      const [sport,drive,eco] = await words(SHFW.limit(profile,'Sport'),3);
      limits.push({Sport:sport & 255, Drive:drive & 255, Eco:eco & 255});
    }
    update({limits});
  }

  async function guard() {
    online();
    const identity = await io.readOrdinary(0x20,0x10,14);
    requireState(identity.length === 14 && String.fromCharCode(...identity).replace(/\0/g,'') === io.serial,closed);
    await firmware();
    const bms = await io.readOrdinary(0x22,0x30,2);
    requireState(decodeRead(0x25,0x30,bms).fields.charging?.value === false, 'Unplug the scooter before using these controls.');
    online();
  }

  // Read speed after the target word has been checked and immediately before
  // writing. Profile and light commands never use this stationary interlock.
  async function checkSettingSpeed(limit:number,wheel:boolean){
    const frame=decodeRead(0x23,0xb4,await io.readOrdinary(0x20,0xb4,16)).fields;
    const speed=frame.speed?.value;
    requireState(typeof frame.batteryPercent?.value==='number'&&frame.batteryPercent.value<=100,stopped);
    requireState(validLimit(limit,extendedRange.maximum()),stopped);
    if(wheel)requireState(belowWheelLimit(speed,limit),'Slow down below your wheel adjustment limit.');
    else requireState(withinStationarySpeed(speed,limit),stopped);
    online();
  }

  // Write exactly one word. A write timeout is ambiguous, so always use a
  // separate, strict SHFW read. Never retry a write on a missing acknowledgement.
  async function write(address:number, next:number) {
    online();
    requireState(Number.isInteger(next) && next>=0 && next<=0xffff,unknownResult);
    try { await io.send(Uint8Array.of(0x20,0x32,address,next & 255,next >>> 8)); }
    catch { online(); }
    for (const ms of address===SHFW.active?[90,160,300]:[90,160]) {
      await io.wait(ms);
      online();
      try {
        const observed=await word(address);
        if(observed===next){
          // This is the matched device reply, not the requested value.
          // Requiring another exchange here lost successful confirmations.
          if(address===SHFW.active)observedProfile(observed);
          return;
        }
      }
      catch { online(); }
    }
    throw new ControlError(unknownResult);
  }

  async function operate(action:Action, task:()=>Promise<void>) {
    if (state.busy) throw new ControlError(busy);
    if (action !== 'inspect' && action !== 'restore') {
      requireState(!state.recovery,interrupted);
      requireState(state.status==='ready',closed);
    }
    update({busy:action,error:undefined,lightResult:undefined});
    try { await task(); }
    catch (error) {
      const message = state.recovery ? interrupted : error instanceof ControlError ? error.message : unknownResult;
      // Keep same-session controls visible. Cached values identify the last
      // confirmed layout, never authority to send another command.
      const invalidate = action === 'inspect' || message === unknownResult || message === closed || message === changed;
      if(invalidate && state.status!=='unsupported')deferRead();
      update({error:message,...(invalidate && state.status !== 'unsupported' ?
        {status:'unavailable' as const,checkedAt:undefined} : {})});
      throw new ControlError(message);
    } finally { update({busy:undefined}); }
  }

  async function restore(record:PendingLight, manual:boolean) {
    update({recovery:true});
    const address = SHFW.lights(record.profile);
    const current = await word(address);
    if (current & SHFW.alwaysOn) {
      const age = Date.now() - record.at;
      // A late or conflicting preference may be intentional. Require an
      // explicit review before clearing just our flag in that case.
      requireState(manual || (age >= 0 && age <= recoveryWindow && current === (record.before | SHFW.alwaysOn)),interrupted);
      await guard();
      const fresh = await word(address);
      requireState(fresh === current,interrupted);
      await write(address,fresh & ~SHFW.alwaysOn);
    }
    await io.storage.remove(io.serial);
    update({recovery:false});
  }

  const inspect = (manual=false) => operate(manual?'restore':'inspect',()=>io.serialize(async()=>{
    await firmware();
    const pending = await io.storage.get(io.serial);
    if (pending !== null) {
      update({recovery:true});
      await restore(parsePending(pending),manual);
      update({lightResult:'restored'});
    } else update({recovery:false});
    await active();
    await wheel();
    await speeds();
    recovered();
    update({status:'ready',verifiedLayout:true});
  }));

  async function selectProfile(profile:ProfileNumber,permitted:()=>boolean=()=>true) {
    const expected=state.active;
    if(!permitted())return;
    return operate('profile',()=>io.serialize(async()=>{
      requireState(profileNumber(profile),changed);
      if(!permitted())return;
      await guard();
      const current = await active();
      if (current === profile || !permitted()) return;
      requireState(current===expected,changed);
      await write(SHFW.active,profile);
    }));
  }

  async function setLimit(profile:ProfileNumber, mode:SpeedMode, expected:number, kmh:number,limit=0) {
    return operate('speed',()=>io.serialize(async()=>{
      requireState(profileNumber(profile) && MODES.includes(mode) && state.limits &&
        state.limits[profile-1][mode] === expected && confirmedCaps(state.limits).includes(kmh),changed);
      await guard();
      const address = SHFW.limit(profile,mode);
      const current = await word(address);
      requireState((current & 255) === expected,changed);
      await checkSettingSpeed(limit,false);
      if (kmh !== expected) await write(address,(current & 0xff00) | kmh);
      await speeds();
      requireState(state.limits[profile-1][mode] === kmh,changed);
    }));
  }

  async function setDiameter(expected:number, inches:number, wheelLimit=DEFAULT_WHEEL_LIMIT_KMH) {
    return operate('wheel',()=>io.serialize(async()=>{
      requireState(validDiameter(inches) && validDiameter(expected) && state.diameter===expected,changed);
      await guard();
      requireState(await word(SHFW.wheel) === expected*10,changed);
      await checkSettingSpeed(wheelLimit,true);
      if (inches !== expected) await write(SHFW.wheel,inches*10);
      await wheel();
      requireState(state.diameter===inches,changed);
    }));
  }

  async function lights(allowed:()=>boolean = ()=>true) {
    return operate('lights',async()=>{
      let pending:PendingLight|undefined;
      let sentAt = 0;
      try {
        await io.serialize(async()=>{
          await guard();
          const profile = await active(), address = SHFW.lights(profile);
          const before = await word(address);
          requireState(before !== 0xffff && await active() === profile,changed);
          if (before & SHFW.alwaysOn) { update({lightResult:'preserved'}); return; }
          const record = {profile,before,at:Date.now()};
          await io.storage.set(io.serial,JSON.stringify(record));
          pending = record;
          // Recheck after the persistence boundary. Do not write after a
          // profile change, ride end or cancellation while waiting for disk.
          requireState(await word(address) === before && await active() === profile && allowed(),changed);
          sentAt = Date.now();
          await write(address,before | SHFW.alwaysOn);
          requireState(await active() === profile,changed);
        });
      } finally {
        if (pending) {
          if (!sentAt) await io.storage.remove(io.serial);
          else {
            // Poll telemetry during the dwell. Restore the original profile
            // even if the rider used a hardware shortcut in the meantime.
            await io.wait(Math.max(0,lightDuration - (Date.now() - sentAt)));
            const original = pending;
            update({recovery:true});
            await io.serialize(()=>restore(original,false));
          }
        }
      }
      if (pending) update({lightResult:'released'});
    });
  }

  // A missed reply only initiates validated reads. Recovery must never replay
  // a profile command or perform a queued light restoration in the background.
  async function reconcile(force=false) {
    const now=Date.now();
    if(!started||polling||state.busy||!io.connected()||state.status==='unsupported'||state.recovery)return;
    const full=state.status==='unavailable';
    if(!force&&(now<retryAfter||(!full&&!retryAfter&&now-lastPoll<10000)))return;
    polling=true;
    lastPoll=now;
    try{
      await io.serialize(async()=>{
        if(state.busy||!io.connected()||state.recovery)return;
        if(full){
          await firmware();
          if(await io.storage.get(io.serial)!==null){
            update({recovery:true,error:interrupted});
            return;
          }
        }
        await active();
        // A Live Activity tap can refresh its binding using one read.
        if(!force||full)await wheel();
        if(full){
          await speeds();
          online();
          update({status:'ready',verifiedLayout:true,error:undefined});
        }
        recovered();
      });
    }catch{
      if(!io.connected()||state.recovery||state.busy||!stateIsSupported())return;
      deferRead();
      if(full||Date.now()-(state.checkedAt??0)>=freshness){
        update({status:'unavailable',error:state.error??unknownResult,checkedAt:undefined});
      }
    }finally{polling=false;}
  }
  function stateIsSupported(){return state.status!=='unsupported';}

  return {
    subscribe(fn:()=>void) { listeners.add(fn); return ()=>{listeners.delete(fn);}; },
    getSnapshot:()=>state,
    start() {
      if (started) return;
      started=true;
      void inspect().catch(()=>{}); // The observable state holds the diagnostic.
    },
    refresh:()=>inspect(), restore:()=>inspect(true),
    selectProfile, setLimit, setDiameter, lights,
    poll:()=>reconcile(),
    refreshProfile:()=>reconcile(true),
  };
}

export type Pro2Controls = ReturnType<typeof createPro2Controls>;

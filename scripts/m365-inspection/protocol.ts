// SPDX-License-Identifier: AGPL-3.0-only
// Independent diagnostic reads; research provenance and uncertainty: docs/M365_INSPECTION.md.
import {batteryReads, BatteryRead, decodeBattery, survey} from '../../src/bluetooth/plugins/pro2Diagnostics';
import {batteryDateCandidate} from './batteryDateCandidate';
import {batteryHealthCandidate, balancingGroupsCandidate} from './batteryExtraCandidates';
import type {BLELink} from '../../src/bluetooth/types';
import {MiUART} from '../../src/bluetooth/plugins/miAuth';
import {NUS, TX, RX, PacketStream} from '../../src/bluetooth/plugins/m365Packets';
import {VehicleRequestChannel, VehicleReplyTimeout} from '../../src/bluetooth/requestChannel';

export const inspectionReads = Object.freeze({
  activeProfile: {register: 0xb2, length: 2},
  profile1Start: {register: 1, length: 32},
  profile1Later: {register: 17, length: 32},
  profile2Start: {register: 60, length: 32},
  profile2Later: {register: 76, length: 32},
  profile3Start: {register: 119, length: 32},
  profile3Later: {register: 135, length: 32},
  // Exploratory continuations from the observed global/profile selector region.
  // These bytes have no setting names or write addresses assigned to them.
  globalStart: {register: 178, length: 32},
  globalLater: {register: 194, length: 32},
  globalEnd: {register: 210, length: 32},
  // Fixed, read-only survey of the full 8-bit SHFW word-address window.
  // Raw response locations only: these are not inferred setting/write addresses.
  window000: {register: 0, length: 32},
  window016: {register: 16, length: 32},
  window032: {register: 32, length: 32},
  window048: {register: 48, length: 32},
  window064: {register: 64, length: 32},
  window080: {register: 80, length: 32},
  window096: {register: 96, length: 32},
  window112: {register: 112, length: 32},
  window128: {register: 128, length: 32},
  window144: {register: 144, length: 32},
  window160: {register: 160, length: 32},
  window176: {register: 176, length: 32},
  window192: {register: 192, length: 32},
  window208: {register: 208, length: 32},
  window224: {register: 224, length: 32},
  window240: {register: 240, length: 32},
} satisfies Record<string, {register: number; length: number}>);
for (const read of Object.values(inspectionReads)) Object.freeze(read);
export type InspectionRead = keyof typeof inspectionReads;

/** No arbitrary registers or SHFW writes are available, even to callers using plain JS. */
export function inspectionReadBody(name: InspectionRead): Uint8Array {
  if (!Object.hasOwn(inspectionReads, name)) throw new Error('Read is not allowlisted');
  const {register, length} = inspectionReads[name];
  return Uint8Array.of(0x20, 0x31, register, length, 0);
}

export function inspectionReply(name: InspectionRead, body: Uint8Array): Uint8Array | undefined {
  if (!Object.hasOwn(inspectionReads, name)) return undefined;
  const {register, length} = inspectionReads[name];
  if (body.length !== length + 3 || body[0] !== 0x23 || body[1] !== 0x31 || body[2] !== register) return undefined;
  return body.slice(3);
}

function touchesHallOffset(register:number, dataBytes:number) {
  const wordCount=Math.ceil(dataBytes/2);
  return Array.from({length:wordCount},(_,index)=>register+index).some(address=>address===0xf4 || address===0xf5);
}

/** Enforce the owner's minimum on every motor-start byte, including multiword writes. */
function enforceOwnerWriteLimits(body:Uint8Array) {
  if (body[1] !== 0x32) return;
  const start = body[2], dataLength = body.length - 3;
  if (start + Math.ceil(dataLength / 2) > 256) throw new Error('Write crosses the SHFW address boundary');
  if (touchesHallOffset(start, dataLength)) throw new Error('Throttle and brake Hall-effect offsets are blocked by owner instruction');
  for (const address of [20, 79, 138]) {
    const offset = (address - start) * 2;
    if (offset >= 0 && offset < dataLength && body[3 + offset] < 2) throw new Error('Motor start speed must be at least 2 km/h');
  }
  for (const address of [34, 93, 152]) {
    const offset = (address - start) * 2;
    if (offset >= 0 && offset < dataLength && (body[3 + offset] & 1)) throw new Error('Negative motor start is blocked by owner instruction');
  }
}

/** Parse a caller-supplied SHFW UART request. Only ordinary SHFW read/write opcodes are accepted.
 * Firmware transfer uses a different transport path and is deliberately unavailable here. */
export function parseRawSHFWBody(text: string): Uint8Array {
  if (typeof text !== 'string' || text.length > 256) throw new Error('Request must be a short hex byte sequence');
  const tokens = text.trim().split(/[ ,]+/).filter(Boolean);
  if (tokens.length < 5 || tokens.length > 64 || tokens.some(token => !/^(?:0x)?[0-9a-f]{1,2}$/i.test(token))) {
    throw new Error('Enter 5 to 64 hexadecimal bytes');
  }
  const bytes = Uint8Array.from(tokens, token => Number.parseInt(token.replace(/^0x/i, ''), 16));
  if (bytes[0] !== 0x20 || ![0x31, 0x32].includes(bytes[1])) throw new Error('Only SHFW UART read/write requests are accepted');
  if (bytes[1] === 0x31 && (bytes.length !== 5 || bytes[4] !== 0)) throw new Error('SHFW read request shape is invalid');
  // Reads carry a byte count and a zero terminator. Writes carry data directly
  // after the register. A prior experiment showed that treating byte 3 as a
  // write length stores it in the scooter's setting value.
  if (bytes[1] === 0x31 && (bytes[3] < 1 || bytes[3] > 58)) throw new Error('Declared read length is outside the request limit');
  if (bytes[1] === 0x32 && bytes.length < 5) throw new Error('SHFW write requires at least one data byte');
  enforceOwnerWriteLimits(bytes);
  return bytes;
}

/** One authenticated UART exchange with no automatic retry. The body is a single 0x20 SHFW read/write request. */
export async function exchangeRawSHFW(link: BLELink, uart: MiUART, body: Uint8Array, signal: AbortSignal): Promise<Uint8Array> {
  if (body.length < 5 || body.length > 64 || body[0] !== 0x20 || ![0x31,0x32].includes(body[1])) throw new Error('Unsupported SHFW request');
  enforceOwnerWriteLimits(body);
  if (signal.aborted) throw new Error('Request cancelled');
  const stream = new PacketStream();
  let disconnected = false;
  const channel = new VehicleRequestChannel(wire => link.write(NUS, TX, wire));
  const cancel = () => channel.cancel(new Error('Request cancelled or scooter disconnected'));
  const stopDisconnect = link.onDisconnect(() => {disconnected = true; cancel();});
  const stop = link.monitor(NUS, RX, chunk => {
    for (const wire of stream.feed(chunk)) { try {channel.receive(uart.decrypt(wire));} catch {/* Ignore invalid or replayed replies. */} }
  }, error => channel.cancel(error));
  signal.addEventListener('abort', cancel, {once:true});
  try {
    if (signal.aborted || disconnected) throw new Error('Request cancelled or scooter disconnected');
    return await channel.send(uart.encrypt(body), response => response.length >= 3 && response[0] === 0x23 && response[1] === body[1] && response[2] === body[2], 2500);
  } finally {
    signal.removeEventListener('abort', cancel); stopDisconnect(); stop(); channel.close();
  }
}

export type CandidateRidingMode=0|1|2;
export type RidingModeTrialResult={
  before:CandidateRidingMode;
  requested:CandidateRidingMode;
  observedRequested:CandidateRidingMode|null;
  restored:CandidateRidingMode|null;
  writeRequestsSent:number;
  targetError?:string;
  restoreError?:string;
};

export function buildRidingModeWriteBody(mode:number):Uint8Array {
  if(mode!==0&&mode!==1&&mode!==2) throw new Error('Riding mode must be Drive (0), Eco (1), or Sport (2)');
  // Independent standard command body: target 0x20, write opcode 0x03,
  // operating-mode register 0x75, uint16 little-endian value.
  return Uint8Array.of(0x20,0x03,0x75,mode,0);
}

async function readRidingMode(link:BLELink,uart:MiUART,signal:AbortSignal):Promise<CandidateRidingMode> {
  if(signal.aborted) throw new Error('Request cancelled');
  const stream=new PacketStream();
  let disconnected=false;
  const channel=new VehicleRequestChannel(wire=>link.write(NUS,TX,wire));
  const cancel=()=>channel.cancel(new Error('Request cancelled or scooter disconnected'));
  const stopDisconnect=link.onDisconnect(()=>{disconnected=true;cancel();});
  const stop=link.monitor(NUS,RX,chunk=>{
    for(const wire of stream.feed(chunk)) {try{channel.receive(uart.decrypt(wire));}catch{/* Ignore invalid or replayed replies. */}}
  },error=>channel.cancel(error));
  signal.addEventListener('abort',cancel,{once:true});
  try {
    if(signal.aborted||disconnected) throw new Error('Request cancelled or scooter disconnected');
    const body=await channel.send(uart.encrypt(Uint8Array.of(0x20,0x01,0x75,2)),
      reply=>reply.length===5&&reply[0]===0x23&&reply[1]===0x01&&reply[2]===0x75,2500);
    const value=body[3]|(body[4]<<8);
    if(value!==0&&value!==1&&value!==2) throw new Error(`Unknown riding mode value ${value}`);
    return value;
  } finally {signal.removeEventListener('abort',cancel);stopDisconnect();stop();channel.close();}
}

/** Restore a known pre-trial mode, using one notification monitor for write and readback. */
export async function restoreRidingMode(link:BLELink,uart:MiUART,mode:CandidateRidingMode,signal:AbortSignal):Promise<CandidateRidingMode> {
  if(signal.aborted) throw new Error('Request cancelled');
  const stream=new PacketStream();let disconnected=false;
  const channel=new VehicleRequestChannel(wire=>link.write(NUS,TX,wire));
  const cancel=()=>channel.cancel(new Error('Request cancelled or scooter disconnected'));
  const stopDisconnect=link.onDisconnect(()=>{disconnected=true;cancel();});
  const stop=link.monitor(NUS,RX,chunk=>{for(const wire of stream.feed(chunk)){try{channel.receive(uart.decrypt(wire));}catch{/* Ignore invalid or replayed replies. */}}},error=>channel.cancel(error));
  signal.addEventListener('abort',cancel,{once:true});
  try {
    if(signal.aborted||disconnected) throw new Error('Request cancelled or scooter disconnected');
    await link.write(NUS,TX,uart.encrypt(buildRidingModeWriteBody(mode)));
    const body=await channel.send(uart.encrypt(Uint8Array.of(0x20,0x01,0x75,2)),reply=>reply.length===5&&reply[0]===0x23&&reply[1]===0x01&&reply[2]===0x75,2500);
    const observed=body[3]|(body[4]<<8);
    if(observed!==mode) throw new Error(`Requested restoration ${mode}, read back ${observed}`);
    return observed;
  } finally {signal.removeEventListener('abort',cancel);stopDisconnect();stop();channel.close();}
}

/**
 * One isolated ordinary-controller mode trial. The tested value is read back,
 * then the exact prior value is written and read back again. No SHFW profile
 * configuration word is touched. Command acknowledgement is not assumed;
 * independent 0x75 reads are the evidence.
 */
export async function trialRidingModeWrite(link:BLELink,uart:MiUART,requested:CandidateRidingMode,signal:AbortSignal,observationMs=0):Promise<RidingModeTrialResult> {
  const body=buildRidingModeWriteBody(requested);
  if(signal.aborted) throw new Error('Request cancelled');
  const stream=new PacketStream();let disconnected=false;
  const channel=new VehicleRequestChannel(wire=>link.write(NUS,TX,wire));
  const cancel=()=>channel.cancel(new Error('Request cancelled or scooter disconnected'));
  const stopDisconnect=link.onDisconnect(()=>{disconnected=true;cancel();});
  const stop=link.monitor(NUS,RX,chunk=>{for(const wire of stream.feed(chunk)){try{channel.receive(uart.decrypt(wire));}catch{/* Ignore invalid or replayed replies. */}}},error=>channel.cancel(error));
  signal.addEventListener('abort',cancel,{once:true});
  let writeRequestsSent=0,observedRequested:CandidateRidingMode|null=null,restored:CandidateRidingMode|null=null;
  let targetError:string|undefined,restoreError:string|undefined;
  try {
    if(signal.aborted||disconnected) throw new Error('Request cancelled or scooter disconnected');
    const read=async()=>{
      const body=await channel.send(uart.encrypt(Uint8Array.of(0x20,0x01,0x75,2)),reply=>reply.length===5&&reply[0]===0x23&&reply[1]===0x01&&reply[2]===0x75,2500);
      const value=body[3]|(body[4]<<8);
      if(value!==0&&value!==1&&value!==2) throw new Error(`Unknown riding mode value ${value}`);
      return value as CandidateRidingMode;
    };
    const before=await read();
    if(before===requested) throw new Error('Choose a different mode from the current mode to test');
    try {
      writeRequestsSent++;
      await link.write(NUS,TX,uart.encrypt(body));
      observedRequested=await read();
      if(observedRequested!==requested) targetError=`Requested ${requested}, read back ${observedRequested}`;
    } catch(error) {targetError=error instanceof Error?error.message:'Mode write or readback failed';}
    if(observedRequested===requested && observationMs>0) await new Promise<void>(resolve=>setTimeout(resolve,Math.min(observationMs,5000)));
    // Once a target write was attempted, send the known baseline even when the
    // target acknowledgement/readback was lost; then independently verify it.
    try {
      writeRequestsSent++;
      await link.write(NUS,TX,uart.encrypt(buildRidingModeWriteBody(before)));
      const response=await channel.send(uart.encrypt(Uint8Array.of(0x20,0x01,0x75,2)),reply=>reply.length===5&&reply[0]===0x23&&reply[1]===0x01&&reply[2]===0x75,2500);
      const observed=response[3]|(response[4]<<8);
      if(observed!==0&&observed!==1&&observed!==2) throw new Error(`Unknown restoration value ${observed}`);
      restored=observed;
      if(restored!==before) restoreError=`Baseline ${before} did not read back; got ${restored}`;
    } catch(error) {restoreError=error instanceof Error?error.message:'Baseline restoration or readback failed';}
    return {before,requested,observedRequested,restored,writeRequestsSent,...(targetError?{targetError}:{}),...(restoreError?{restoreError}:{})};
  } finally {signal.removeEventListener('abort',cancel);stopDisconnect();stop();channel.close();}
}

export interface InspectionResult {
  schema: 1;
  probeRevision: 'readonly-shfw-7';
  capturedAt: string;
  provenance: 'authenticated-vehicle-response';
  retries: {target: number; opcode: number; register: number}[];
  firmwareBytes: number[];
  lightPreference: {rawWord:number; capturedAt:string} | null;
  controllerStatus: {rawWord:number; capturedAt:string} | null;
  ridingMode: {rawWord: number; capturedAt: string} | null;
  batteryPercent: number;
  speedMetresPerSecond: number;
  blocks: Partial<Record<InspectionRead, {register: number; bytes: number[]; capturedAt: string}>>;
  failures: InspectionRead[];
  configuration: ReturnType<typeof survey>;
  battery: Partial<Record<BatteryRead, {capturedAt: string; reading: ReturnType<typeof decodeBattery>}>>;
  batteryFailures: BatteryRead[];
  batteryDateCandidate: {rawWord: number; date: string | null; capturedAt: string; provenance: 'unverified-candidate'} | null;
  batteryExtraCandidates: Partial<Record<'health' | 'balancing', {rawWord: number; interpretation: number | number[] | null; capturedAt: string; provenance: 'unverified-candidate'}>>;
}

/** Uses existing authenticated transport and framing. Keep tentative interpretations separate from measured bytes. */
export async function inspectMiSession(link: BLELink, uart: MiUART, signal: AbortSignal): Promise<InspectionResult> {
  if (signal.aborted) throw new Error('Inspection cancelled');
  const stream = new PacketStream();
  let disconnected = false;
  const channel = new VehicleRequestChannel(wire => link.write(NUS, TX, wire));
  const cancel = () => channel.cancel(new Error('Inspection cancelled or disconnected'));
  const stopDisconnect = link.onDisconnect(() => {disconnected = true; cancel();});
  const stop = link.monitor(NUS, RX, chunk => {
    for (const wire of stream.feed(chunk)) {
      try {channel.receive(uart.decrypt(wire));} catch {/* Invalid authentication/replayed frames never become observations. */}
    }
  }, error => channel.cancel(error));
  signal.addEventListener('abort', cancel, {once: true});
  const retries: InspectionResult['retries'] = [];
  const send = (body: Uint8Array, match: (reply: Uint8Array) => boolean) => {
    if (signal.aborted || disconnected) throw new Error('Inspection cancelled or disconnected');
    return channel.send(uart.encrypt(body), match, 2500);
  };
  // Retry only completed response timeouts on this fixed read-only path.
  // Encrypt each fresh request independently. Never resend a captured frame.
  const exchange = async (body: Uint8Array, match: (reply: Uint8Array) => boolean) => {
    try {
      return await send(body, match);
    } catch (error) {
      if (!(error instanceof VehicleReplyTimeout) || signal.aborted || disconnected || retries.length >= 4) throw error;
      retries.push({target: body[0], opcode: body[1], register: body[2]});
      return send(body, match);
    }
  };
  const ordinaryRead = async (register: number, length: number) => {
    const reply = await exchange(Uint8Array.of(0x20, 1, register, length),
      b => b.length === length + 3 && b[0] === 0x23 && b[1] === 1 && b[2] === register);
    return reply.slice(3);
  };
  try {
    // Verify the same controller telemetry contract already used by Velunivo before probing SHFW.
    const telemetry = await ordinaryRead(0xb4, 16);
    const view = new DataView(telemetry.buffer, telemetry.byteOffset, telemetry.byteLength);
    const batteryPercent = view.getUint16(0, true), speedMetresPerSecond = view.getInt16(2, true) / 3600;
    if (batteryPercent > 100 || speedMetresPerSecond < 0 || speedMetresPerSecond > 0.15) {
      throw new Error('A stationary compatible controller response is required');
    }
    const firmwareBytes = Array.from(await ordinaryRead(0x1a, 2));
    const optionalWord = async (register: 0x75 | 0x7d | 0xb2) => {
      try {
        const bytes = await ordinaryRead(register, 2);
        return {rawWord: bytes[0] | (bytes[1] << 8), capturedAt: new Date().toISOString()};
      } catch (error) {
        if (signal.aborted || disconnected) throw error;
        return null;
      }
    };
    const ridingMode = await optionalWord(0x75);
    const lightPreference = await optionalWord(0x7d);
    const controllerStatus = await optionalWord(0xb2);
    const result: InspectionResult = {schema: 1, probeRevision: 'readonly-shfw-7', capturedAt: new Date().toISOString(),
      provenance: 'authenticated-vehicle-response', retries, firmwareBytes, ridingMode, lightPreference, controllerStatus, batteryPercent, speedMetresPerSecond, configuration: null, battery: {}, batteryFailures: [], batteryDateCandidate: null, batteryExtraCandidates: {}, blocks: {}, failures: []};
    for (const name of Object.keys(inspectionReads) as InspectionRead[]) {
      try {
        const response = await exchange(inspectionReadBody(name), b => inspectionReply(name, b) !== undefined);
        result.blocks[name] = {register: inspectionReads[name].register, bytes: Array.from(inspectionReply(name, response)!), capturedAt: new Date().toISOString()};
      } catch (error) {
        if (signal.aborted || disconnected) throw error;
        result.failures.push(name);
      }
    }
    result.configuration = survey(result.blocks);
    for (const name of Object.keys(batteryReads) as BatteryRead[]) {
      const [register, length] = batteryReads[name];
      try {
        const response = await exchange(Uint8Array.of(0x22, 1, register, length),
          b => b.length === length + 3 && b[0] === 0x25 && b[1] === 1 && b[2] === register);
        const reading = decodeBattery(name, response.slice(3));
        if (reading === null) result.batteryFailures.push(name);
        else result.battery[name] = {capturedAt: new Date().toISOString(), reading};
      } catch (error) {
        if (signal.aborted || disconnected) throw error;
        result.batteryFailures.push(name);
      }
    }
    // Older M365 documents identify this BMS word as a packed production date.
    // Keep the raw value and candidate interpretation separate from verified telemetry.
    try {
      const response=await exchange(Uint8Array.of(0x22,1,0x20,2),b=>b.length===5&&b[0]===0x25&&b[1]===1&&b[2]===0x20);
      const rawWord=response[3]|(response[4]<<8);
      result.batteryDateCandidate={rawWord,date:batteryDateCandidate(rawWord),capturedAt:new Date().toISOString(),provenance:'unverified-candidate'};
    } catch(error) {if(signal.aborted||disconnected) throw error;}
    for(const [name,register] of [['health',0x3b],['balancing',0x36]] as const) {
      try {
        const response=await exchange(Uint8Array.of(0x22,1,register,2),b=>b.length===5&&b[0]===0x25&&b[1]===1&&b[2]===register);
        const rawWord=response[3]|(response[4]<<8);
        result.batteryExtraCandidates[name]={rawWord,interpretation:name==='health'?batteryHealthCandidate(rawWord):balancingGroupsCandidate(rawWord),capturedAt:new Date().toISOString(),provenance:'unverified-candidate'};
      } catch(error) {if(signal.aborted||disconnected) throw error;}
    }
    return result;
  } finally {
    signal.removeEventListener('abort', cancel);
    stopDisconnect(); stop(); channel.close();
  }
}

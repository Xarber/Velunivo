import {diagnostic,verboseDiagnostic} from '../../core/diagnosticEvents';
import {VehicleRequestChannel} from '../requestChannel';
import { VehicleApprovalRequiredError } from '../approvalRetry';
import { BLEDeviceInfo, VehicleProtocolPlugin, ProtocolSession, Capabilities } from '../types';
import { NUS, TX, RX, PacketStream, validPlain, readPacket,scheduledRead, lockPacket, decodeRead } from './m365Packets';
import {authenticateMi,MI,CONTROL,DATA,MiUART} from './miAuth';
import {createPro2Controls} from './pro2Controls';
import {isPro2} from './pro2ShfwLayout';
import { LegacyCrypto } from './legacyCrypto';
import {withinLockSpeed,LOCK_SPEED_HINT} from './m365ControlPolicy';
const capabilities:Capabilities={electricalSign:'positive-discharge',fields:['charging','speed','batteryPercent','voltage','current','power','batteryTemperature','odometer','tripDistance','signal','ridingMode'],commands:['readTelemetry','lock','unlock'],authentication:'Mi FE95 registration and saved-token login, legacy UART or 5AA5 approval',limitations:['Mi FE95 communication requires physical hardware validation.','Pro 2 BLE129/compatible first-generation crypto requires hardware validation.','Charging uses documented BMS status bit 6 and needs physical charger validation. Cycles and motor/controller temperature are not declared.','Current is positive discharge, negative return current; regeneration is not charging.']};
export const XiaomiM365Plugin:VehicleProtocolPlugin={id:'xiaomi-m365-v1',manufacturer:'Xiaomi',vehicleTypes:['electric_scooter'],models:['M365 family','Mi Electric Scooter Pro 2 (compatible BLE firmware)'],services:[NUS,MI],manufacturerFilters:[0x20,0x22,0x25,0x28,0x29,0x2b].flatMap(model=>[{companyIdentifier:0x424e,dataPrefix:[model]},{companyIdentifier:0x434e,dataPrefix:[0,model]}]),capabilities,
 detect(device:BLEDeviceInfo){
  const hasUART=device.services.some(x=>x.toLowerCase()===NUS),m=device.manufacturerData;
  const signature=!!m && m[0]===0x4e && ((m[1]===0x42 && [0x20,0x22,0x25,0x28,0x29,0x2b].includes(m[2])) || (m[1]===0x43 && m[2]===0 && [0x20,0x22,0x25,0x28,0x29,0x2b].includes(m[3])));
  // Names are user-editable, not vehicle identity. Browser candidates stay uncertain until a real handshake.
  return signature || (hasUART && device.verifiedProtocol==='xiaomi-m365-v1')
   ? {compatible:true,model:'Xiaomi M365 family'}
   : {compatible:false,uncertain:hasUART && device.discoverySource==='web-gatt',reason:'Requires a documented Xiaomi-family manufacturer advertisement signature or verified read-only vehicle identity and telemetry.'};
 },
 async open(link,ctx){
 if(ctx.signal?.aborted)throw new Error('Connection cancelled');
 if(!await link.hasCharacteristic(NUS,TX) || !await link.hasCharacteristic(NUS,RX))throw new Error('This device does not expose the supported vehicle data service.');
 let mi:MiUART|undefined;if(await link.hasCharacteristic(MI,CONTROL) && await link.hasCharacteristic(MI,DATA))mi=await authenticateMi(link,ctx);
 let closed=false,encrypted=false,crypto:LegacyCrypto|undefined,poll:ReturnType<typeof setTimeout>|undefined,failures=0,lastControllerResponse=Date.now(),powerApproved=false;
 const stream=new PacketStream(),requests=new VehicleRequestChannel(wire=>link.write(NUS,TX,wire));
 const stop=link.monitor(NUS,RX,data=>{for(const packet of stream.feed(data)){try{const body=packet[1]===0xab?mi?.decrypt(packet):packet[0]===0x55?(validPlain(packet)?packet.slice(3,-2):undefined):crypto?.decrypt(packet);if(body?.[0]===0x21 && body[1]===0x3e && body[2]===0x5c && body[3]===1)powerApproved=true;if(body)requests.receive(body);}catch{/* Bad checksums/replays are ignored; request timeout handles missing valid data. */}}},error=>{requests.cancel(error);void link.disconnect().catch(()=>{});});
 const exchange=(wire:Uint8Array,match:(b:Uint8Array)=>boolean,timeout=1800)=>requests.send(wire,match,timeout);
 const readDirect=async(target:number,reg:number,size:number)=>{const wire=mi?mi.encrypt(Uint8Array.from([target,1,reg,size])):encrypted?crypto!.encrypt(Uint8Array.from([0x3e,target,1,reg,size])):readPacket(target,reg,size);const body=await exchange(wire,b=>encrypted?b.length===size+4 && b[0]===(target===0x20?0x20:0x22) && b[1]===0x3e && b[2]===1 && b[3]===reg:b.length===size+3 && b[0]===(target===0x20?0x23:0x25) && b[1]===1 && b[2]===reg);return body.slice(encrypted?4:3);};
 let queue:Promise<unknown>=Promise.resolve();const serialized=<T,>(task:()=>Promise<T>):Promise<T>=>{const run=queue.then(task,task);queue=run.catch(()=>{});return run;};
 const read=(target:number,reg:number,size:number)=>serialized(()=>readDirect(target,reg,size));
 const setLocked=(locked:boolean,allowed?:()=>boolean,maximumKmh?:number,recentSpeed?:()=>boolean)=>serialized(async()=>{
  // Check inside the serialized operation. A recent, below-limit observation
  // on this same session saves a BLE round trip as the radio gets weaker.
  if(!recentSpeed?.()){
    const updateSpeed=decodeRead(0x23,0xb4,await readDirect(0x20,0xb4,16));
    ctx.emit(updateSpeed);
    if(!withinLockSpeed(updateSpeed.fields.speed?.value,maximumKmh))throw new Error(LOCK_SPEED_HINT);
  }
  if(closed||ctx.signal?.aborted||allowed&&!allowed())throw new Error('Connection cancelled');
  const command=locked?0x70:0x71,wire=mi?mi.encrypt(Uint8Array.from([0x20,3,command,1,0])):encrypted?crypto!.encrypt(Uint8Array.from([0x3e,0x20,3,command,1,0])):lockPacket(locked);
  // Some firmware omits write acknowledgements: always verify the actual ESC status afterwards.
  try{await exchange(wire,b=>encrypted?b[0]===0x20&&b[1]===0x3e&&b[2]===3&&b[3]===command:b[0]===0x23&&b[1]===3&&b[2]===command);}catch{/* Read-back decides success, never assume a write succeeded. */}
  const status=await readDirect(0x20,0xb2,2),update=decodeRead(0x23,0xb2,status);ctx.emit(update);if(update.extensions?.locked?.value!==locked)throw new Error('Vehicle lock state could not be verified.');
 });
 const cancel=()=>{requests.cancel(new Error('Connection cancelled'));void close();};
 const close=async()=>{if(closed)return;closed=true;ctx.signal?.removeEventListener('abort',cancel);if(poll)clearTimeout(poll);stop();requests.close();};
 ctx.signal?.addEventListener('abort',cancel,{once:true});
 try{
 let serial:Uint8Array;
 try{serial=await read(0x20,0x10,14);}catch(error){
  if(mi || error instanceof Error && error.message!=='Vehicle did not respond')throw error;
  if(closed)throw new Error('Connection cancelled');
  encrypted=true;crypto=new LegacyCrypto(link.device.name || '');ctx.phase('Checking encrypted vehicle authentication…');
  const first=await exchange(crypto.encrypt(Uint8Array.from([0x3e,0x21,0x5b,0])),b=>b[0]===0x21 && b[1]===0x3e && b[2]===0x5b && b.length===34,4000);serial=first.slice(20,34);
  const appKey=ctx.random(16);ctx.phase('Toggle the vehicle headlight to approve Velunivo. If it is already on, turn it off and back on with short power-button presses.');
  const approvalDeadline=ctx.approvalDeadline ?? Date.now()+5000;let approved=false;for(let retry=0;retry<5 && Date.now()<approvalDeadline && !approved && !closed;retry++){const at=Date.now();try{const response=await exchange(crypto.encrypt(Uint8Array.from([0x3e,0x21,0x5c,0,...appKey])),b=>b[0]===0x21 && b[1]===0x3e && b[2]===0x5c,2500);approved=response[3]===1;}catch{/* bounded retry with the same ephemeral app key */}if(!approved)await new Promise(resolve=>setTimeout(resolve,Math.max(0,1000-(Date.now()-at))));approved ||= powerApproved;}
  if(!approved)throw new VehicleApprovalRequiredError('Turn on the headlight. Velunivo will reconnect and retry automatically.');
  ctx.phase('Headlight approval received. Completing authentication…');let authenticated=false;for(let retry=0;retry<3 && !authenticated;retry++){try{await exchange(crypto.encrypt(Uint8Array.from([0x3e,0x21,0x5d,0,...serial])),b=>b[0]===0x21 && b[1]===0x3e && b[2]===0x5d && b[3]===1,2500);authenticated=true;}catch{/* bounded retry */}}
  if(!authenticated)throw new Error('This Bluetooth firmware uses unsupported authentication. GPS navigation remains available.');
 }
 const serialText=String.fromCharCode(...serial).replace(/\0/g,'');if(!/^[\x20-\x7e]{6,14}$/.test(serialText))throw new Error('The vehicle identity could not be verified.');
 ctx.phase('Verifying real vehicle telemetry…');const first=await read(0x20,0xb4,16).catch(()=>{throw new Error('Bluetooth authentication completed, but the controller telemetry did not respond. Try again; this firmware may use unsupported telemetry registers.');});const verified=decodeRead(0x23,0xb4,first);if(Number(verified.fields.batteryPercent?.value)>100 || Number(verified.fields.speed?.value)<0 || Number(verified.fields.speed?.value)>55)throw new Error('Vehicle returned unsupported telemetry registers.');ctx.emit(verified);
 let firmware:string|undefined;try{const v=await read(0x20,0x1a,2);firmware=`0x${(v[0]+v[1]*256).toString(16)}`;}catch{/* optional identity register */}
 const uart=mi;
 const shfw=uart && ctx.shfwStorage && isPro2(link.device,serialText) ? createPro2Controls({
  serial:serialText,storage:ctx.shfwStorage,
  connected:()=>!closed && !ctx.signal?.aborted,
  serialize:serialized,readOrdinary:readDirect,
  request:(body,matches)=>exchange(uart.encrypt(body),matches),
  send:body=>link.write(NUS,TX,uart.encrypt(body)),
  profileUpdated:value=>ctx.emit({fields:{},extensions:{shfwProfile:{value,timestamp:Date.now(),source:'vehicle',unit:'count'}}}),
  wait:ms=>new Promise(resolve=>setTimeout(resolve,ms)),
 }) : undefined;
 const unavailable=new Map<number,number>();let tick=0,lastSignal=0,proximity=false,departureUntil=0;
 async function cycle(){if(closed)return;try{const request=scheduledRead(tick++);if(Date.now()-(unavailable.get(request.reg) ?? 0)>=60000){try{const data=await read(request.target,request.reg,request.size);verboseDiagnostic('bluetooth','read-response',{target:request.target,register:request.reg,bytes:Array.from(data)});ctx.emit(decodeRead(request.target===0x20?0x23:0x25,request.reg,data));if(request.reg===0xb4){failures=0;lastControllerResponse=Date.now();}}catch(error){diagnostic('bluetooth','read-failed',{target:request.target,register:request.reg,error:error instanceof Error?error.message:'Read failed'});if(request.reg!==0xb4){if(request.reg!==0xb2)unavailable.set(request.reg,Date.now());}else if(++failures>=5&&Date.now()-lastControllerResponse>=20000){await link.disconnect();return;}}}if(!closed && (proximity?Date.now()-lastSignal>=(Date.now()<departureUntil?450:1200):tick%10===0)){
   lastSignal=Date.now();
   const signal=await link.readRSSI();
   if(!closed&&signal!==null&&signal>=-126&&signal<0&&Date.now()-lastSignal<3000)
     ctx.emit({fields:{signal:{value:signal,timestamp:Date.now(),source:'vehicle',unit:'dBm'}}});
  }}catch{/* disconnection is owned by bridge */}if(!closed && shfw)void shfw.poll();if(!closed)poll=setTimeout(()=>void cycle(),350);}
 poll=setTimeout(()=>void cycle(),350);
 return {shfw,setProximityMonitoring:mi||encrypted?(enabled:boolean)=>{proximity=enabled;if(!enabled)departureUntil=0;}:undefined,
  // Reuse the serialized telemetry cycle. The boost has an absolute expiry
  // even when a background observer is suspended and cannot disarm it.
  setDepartureSampling:(enabled:boolean)=>{
    if(!enabled){departureUntil=0;return;}
    if(proximity&&Date.now()>=departureUntil){
      departureUntil=Date.now()+8000;
      lastSignal=0;
    }
  },identity:{serial:serialText,firmware,model:'Xiaomi M365 family'},capabilities,close,setLocked,refreshTelemetry:async()=>{
   ctx.emit(decodeRead(0x23,0xb4,await read(0x20,0xb4,16)));
   // Status is a separate register. Missing status must not discard a valid speed.
   if(!closed)try{ctx.emit(decodeRead(0x23,0xb2,await read(0x20,0xb2,2)));}catch{diagnostic('bluetooth','lock-status-unavailable');}
  }} satisfies ProtocolSession;
 }catch(e){await close();throw e;}
 }};

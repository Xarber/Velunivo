import {applyMatchedKey} from '../core/accountPairings';
import type {ScooterKey} from '../../server/shared/pairingData';
import {lockLimit,lockSpeedAllowed,LOCK_SPEED_HINT} from './plugins/m365ControlPolicy';
import {diagnostic,verboseDiagnostic} from '../core/diagnosticEvents';
import {openWithApprovalRetry} from './approvalRetry';
import { Association, BLEDeviceInfo, BLELink, BLETransport, BridgeSnapshot, ProtocolSession, VehicleType, MissingBLEGrantError, SavedPairingRejectedError } from './types';
import { PluginRegistry } from './registry';
import {canPairVehicle} from './policy';
import { normalize } from './telemetry';
export interface AssociationStorage {load():Promise<Association[]>;save(value:Association[]):Promise<void>;}
export class BluetoothVehicleBridge {
 private connectionCounters=new Map<string,import('./types').ConnectionDiagnostics>();
 private telemetryCache=new Map<string,BridgeSnapshot['fields']>();
 private snapshot:BridgeSnapshot={state:'idle',message:'Not connected',fields:{},extensions:{}};private listeners=new Set<()=>void>();private links=new Map<string,Association>();private discoveryCredentials=new Map<string,Record<string,string>>();private session?:ProtocolSession;private link?:BLELink;private inflight?:Promise<void>;private reconnecting?:{vehicleId:string;promise:Promise<void>};private abort?:AbortController;private generation=0;private consumers=new Set<symbol>();private retry?:ReturnType<typeof setTimeout>;private attempt=0;private stopScan?:()=>void;private scanTimer?:ReturnType<typeof setTimeout>;private disconnectListener?:()=>void;private adapterStop?:()=>void;private manual=false;private target?:Association;private automatic=true;private refreshing=false;private grantNeeded=new Set<string>();private rePairNeeded=new Set<string>();
 get autoReconnect(){return this.automatic;}
 set autoReconnect(value:boolean){this.automatic=value;if(!value && this.retry){clearTimeout(this.retry);this.retry=undefined;}else if(value)this.foreground();}
 constructor(readonly registry:PluginRegistry,private transport:BLETransport,private storage:AssociationStorage,private random:(length:number)=>Uint8Array,private shfwStorage?:import('./plugins/pro2Controls').ShfwStorage,
   private claimAccountKey?:(id:string)=>Promise<ScooterKey|undefined>,
   private controlStore?:(serial:string)=>Pick<ReturnType<typeof import('./plugins/shfwStore').storeFor>,'getSnapshot'|'subscribe'|'open'>){}
 private stopLimits?:()=>void;
 private observeLimits(){
  this.stopLimits?.();this.stopLimits=undefined;
  const serial=this.session?.identity.serial;
  if(!this.controlStore||!serial||this.snapshot.simulated||this.snapshot.pluginId!=='xiaomi-m365-v1'){
   this.snapshot={...this.snapshot,controlLimits:undefined};
   return;
  }
  const store=this.controlStore(serial);
  const read=()=>{
   const state=store.getSnapshot();
   if(!state.ready||state.saving)return null;
   const {lockLimitKmh,unlockLimitKmh,speedLimitKmh,wheelLimitKmh}=state.preferences;
   return {lockLimitKmh,unlockLimitKmh,speedLimitKmh,wheelLimitKmh};
  };
  this.snapshot={...this.snapshot,controlLimits:read()};
  this.stopLimits=store.subscribe(()=>{
   const controlLimits=read();
   if(JSON.stringify(controlLimits)!==JSON.stringify(this.snapshot.controlLimits))this.publish({controlLimits});
  });
  void store.open();
 }
 /** Update matching associations without interrupting an active link. A new
  * controller or an unmatched serial still requires an explicit local scan. */
 acceptSyncedKeys(keys:ScooterKey[]){
  let changed=false;
  for(const key of keys){
    const a=this.links.get(key.vehicleId);
    if(!a)continue;
    const next=applyMatchedKey(a,key);
    if(next===a)continue;
    a.credentials=next.credentials;a.associatedAt=next.associatedAt;
    this.discoveryCredentials.delete(a.device.id);
    if(this.rePairNeeded.delete(a.vehicleId)&&this.target===a&&this.autoReconnect)this.manual=false;
    changed=true;
  }
  if(changed){
    const id=this.snapshot.vehicleId;
    this.publish({rePairRequired:id?this.rePairNeeded.has(id):false});
    this.foreground();
  }
 }
 private lossListeners=new Set<()=>void>();
 onUnexpectedLoss=(fn:()=>void)=>{this.lossListeners.add(fn);return()=>{this.lossListeners.delete(fn);};};
 getSnapshot=()=>this.snapshot;
 subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn);};};
 private publish(value:Partial<BridgeSnapshot>){if(value.fields)verboseDiagnostic('bluetooth','telemetry',{fields:value.fields,simulated:value.simulated??this.snapshot.simulated});if(value.state||value.message)diagnostic('bluetooth','state',{state:value.state??this.snapshot.state,message:value.message});const vehicleId=value.vehicleId??this.snapshot.vehicleId,simulated=value.simulated??this.snapshot.simulated;
 if(vehicleId&&value.fields){const key=vehicleId+':'+(value.device?.id??this.snapshot.device?.id??'')+':'+!!simulated,previous=this.telemetryCache.get(key)??{},supported=value.capabilities?.fields??this.snapshot.capabilities?.fields??Object.keys({...previous,...value.fields}) as import('./types').Metric[];value={...value,fields:normalize({fields:value.fields},supported,previous)};this.telemetryCache.set(key,value.fields!);}
 if(vehicleId){let counters=this.connectionCounters.get(vehicleId);if(!counters){counters={attempts:0,failures:0,disconnects:0};this.connectionCounters.set(vehicleId,counters);}if(value.state&&value.state!==this.snapshot.state){if(value.state==='connecting'||value.state==='reconnecting'&&value.message==='Connecting to vehicle…')counters.attempts++;if(value.state==='error'&&(this.snapshot.state==='connecting'||this.snapshot.state==='reconnecting'||this.snapshot.state==='authenticating'))counters.failures++;if((value.state==='disconnected'||value.linkLostAt)&&this.snapshot.state==='connected')counters.disconnects++;}value={...value,connectionDiagnostics:{...counters}};}
 // A retry can move through several connection states. Keep the original
 // loss time until the same vehicle is recovered or deliberately dismissed.
 if(value.state==='connected'||this.manual||value.simulated||
    (value.vehicleId&&value.vehicleId!==this.snapshot.vehicleId)||
    (value.device&&value.device.id!==this.snapshot.device?.id))value.linkLostAt=undefined;
 this.snapshot={...this.snapshot,...value};
 if(value.state==='connected')this.observeLimits();
 if(value.state&&value.state!=='connected'){this.stopLimits?.();this.stopLimits=undefined;}
 for(const fn of this.listeners)fn();}
 // A background task and the app can be created by the same launch. Never
 // replace a live session's saved association with a second startup object.
 private boot?:Promise<void>;
 ensureInitialized(){
  if(!this.boot)this.boot=this.initialize().catch(error=>{this.boot=undefined;throw error;});
  return this.boot;
 }
 async initialize(){const records=await this.storage.load();for(const a of records){const p=this.registry.get(a.pluginId);if(canPairVehicle(a.vehicleId) && a.schema===1 && !a.simulated && p && p.vehicleTypes.includes(a.vehicleType))this.links.set(a.vehicleId,a);}if(records.some(a=>!canPairVehicle(a.vehicleId)))await this.storage.save(records.filter(a=>canPairVehicle(a.vehicleId)));this.publish({});}
 async retainVehicles(ids:readonly string[]){const valid=new Set(ids.filter(canPairVehicle));for(const id of [...this.links.keys()])if(!valid.has(id))await this.forget(id);if(this.target && !valid.has(this.target.vehicleId)){await this.disconnect();this.target=undefined;}}
 association(vehicleId:string){return this.links.get(vehicleId);}
 /** A discovery or a replacement handshake has no control authority until saved. */
 shfw(vehicleId:string){return this.verifiedM365(vehicleId)?.shfw;}
 verifiedM365(vehicleId:string){
  const a=this.links.get(vehicleId),s=this.snapshot;
  if(!a || a!==this.target || a.simulated || s.simulated || s.state!=='connected' ||
     s.vehicleId!==vehicleId || s.pluginId!=='xiaomi-m365-v1' || a.pluginId!==s.pluginId ||
     a.device.id!==this.link?.device.id || !a.identity.serial || a.identity.serial!==this.session?.identity.serial)return;
  return this.session;
 }
 private adapterBlocked=false;
 private draining?:Promise<void>;
 private observe(){
  if(this.adapterStop)return;
  this.adapterStop=this.transport.observeState(state=>{
   if(this.snapshot.simulated)return;
   if(state==='PoweredOn'){
    const restored=this.adapterBlocked;
    this.adapterBlocked=false;
    if(restored)this.attempt=0;
    this.schedule(restored);
    return;
   }
   if(state==='Unknown')return;
   this.adapterBlocked=true;
   this.endScan();
   if(this.retry)clearTimeout(this.retry);
   this.retry=undefined;
   const temporary=state==='PoweredOff'||state==='Resetting';
   const message=temporary?'Bluetooth is turned off.':state==='Unauthorized'?'Bluetooth permission is denied.':'Bluetooth is unavailable on this device.';
   this.loseLink(temporary,message);
  });
 }
 async discover(type:VehicleType,onDevice:(device:BLEDeviceInfo,pluginId:string,model:string)=>void,vehicleId?:string){if(this.transport.chooseDevice)return this.discoverWeb(type,onDevice,vehicleId);await this.disconnect();try{await this.transport.ready(true);this.observe();}catch(e){this.publish({state:'error',message:e instanceof Error?e.message:'Bluetooth is unavailable'});throw e;}this.publish({state:'scanning',message:'Looking for supported vehicles…'});const seen=new Set<string>(),eligible=this.registry.forType(type);if(!eligible.length){this.publish({state:'idle',message:'No supported Bluetooth protocols are installed for this vehicle type yet.'});return;}this.stopScan=await this.transport.scan(eligible.some(p=>p.manufacturerFilters?.length)?[]:[...new Set(eligible.flatMap(p=>p.services))],d=>{const hit=this.registry.identify(d,type);if(hit && d.connectable!==false){if(!seen.has(d.id)){seen.add(d.id);verboseDiagnostic('bluetooth','recognized-device',{protocol:hit.plugin.id,model:hit.detection.model,services:d.services,rssi:d.rssi,manufacturerBytes:d.manufacturerData?.length,companyIdentifier:d.manufacturerData&&d.manufacturerData.length>=2?d.manufacturerData[0]|d.manufacturerData[1]<<8:undefined});}onDevice(d,hit.plugin.id,hit.detection.model || hit.plugin.manufacturer);}},e=>{this.endScan();this.publish({state:'error',message:e.message});});this.scanTimer=setTimeout(()=>{this.endScan();if(this.snapshot.state==='scanning')this.publish({state:'idle',message:'Scan finished. Move near your vehicle and retry if it was not found.'});},12000);}
 private async discoverWeb(type:VehicleType,onDevice:(device:BLEDeviceInfo,pluginId:string,model:string)=>void,vehicleId?:string){
  if(vehicleId && !canPairVehicle(vehicleId))throw new Error('Public sharing vehicles cannot connect to Bluetooth.');
  const eligible=this.registry.forType(type);if(!eligible.length)throw new Error('No supported Bluetooth protocol is installed for this vehicle type.');
  // Invoke the chooser synchronously in the user's tap; disconnecting first would lose user activation.
  const chosen=this.transport.chooseDevice!([...new Set(eligible.flatMap(p=>p.services))],eligible.flatMap(p=>p.manufacturerFilters ?? [])).then(device=>({device}),error=>({error}));
  this.endScan();let cancelled=false;const cancelSelection=()=>{cancelled=true;};this.stopScan=cancelSelection;
  const selection=await chosen;if(this.stopScan===cancelSelection)this.stopScan=undefined;if(cancelled)return;if('error' in selection)throw selection.error;
  const associated=[...this.links.values()].find(a=>a.vehicleType===type && a.device.id===selection.device.id);
  if(associated){await this.reconnect(associated.vehicleId);onDevice({...associated.device,verifiedProtocol:associated.pluginId},associated.pluginId,associated.identity.model);return;}
  await this.disconnect();const generation=this.generation;const abort=new AbortController();this.abort=abort;this.stopScan=()=>abort.abort();
  this.publish({state:'scanning',message:'Choose your vehicle in the browser. Its identity will be verified before it appears.'});
  let link:BLELink|undefined,session:ProtocolSession|undefined,adopted=false;let discoveryFields:BridgeSnapshot['fields']={};
  try{const result=selection;if(abort.signal.aborted || generation!==this.generation)return;
   const device=result.device;const candidates=eligible.filter(p=>p.detect(device).compatible || p.detect(device).uncertain);
   if(candidates.length!==1)throw new Error('The selected device is not a recognized vehicle candidate.');
   const plugin=candidates[0];
   // A chooser grant is browser-local. Never cache an unverified cloud token
   // against a selected device or persist it until its serial is confirmed.
   const staged=vehicleId&&type==='electric_scooter'&&plugin.id==='xiaomi-m365-v1'&&!this.links.has(vehicleId)
     ?await this.claimAccountKey?.(vehicleId):undefined;
   if(abort.signal.aborted||generation!==this.generation)return;
   const credentials=staged?{miToken:staged.miToken}:this.discoveryCredentials.get(device.id)??{};
   if(!staged)this.discoveryCredentials.set(device.id,credentials);
   link=await this.transport.connect(device,abort.signal);if(abort.signal.aborted)throw new Error('Selection cancelled');
   const opened=await openWithApprovalRetry(plugin,link,this.transport,{signal:abort.signal,shfwStorage:this.shfwStorage,random:this.random,credentials,phase:message=>this.publish({message}),emit:update=>{discoveryFields=normalize(update,plugin.capabilities.fields,discoveryFields);if(adopted)this.publish({fields:discoveryFields,extensions:{...this.snapshot.extensions,...update.extensions}});}},next=>{link=next;});link=opened.link;session=opened.session;
   if(abort.signal.aborted || generation!==this.generation)return;
   if(staged&&session.identity.serial!==staged.serial)
     throw new Error('That is a different vehicle. Choose the originally paired vehicle.');
   // Proof is added only after a real protocol identity and telemetry exchange succeeds.
   const verified={...device,verifiedProtocol:plugin.id};
   if(vehicleId){
    const association:Association={schema:1,vehicleId,vehicleType:type,device:verified,pluginId:plugin.id,credentials,identity:session.identity,associatedAt:staged?.associatedAt??Date.now()};
    await this.storage.save([...this.links.values()].filter(a=>a.vehicleId!==vehicleId).concat(association));
    this.links.set(vehicleId,association);this.target=association;this.manual=false;this.link=link;this.session=session;adopted=true;this.attempt=0;
    this.disconnectListener=link.onDisconnect(()=>{void this.lostConnection(generation);});
    this.publish({state:'connected',vehicleId,device:verified,pluginId:plugin.id,simulated:false,fields:discoveryFields,extensions:{},capabilities:session.capabilities,connectedAt:Date.now(),message:'Connected'});
    onDevice(verified,plugin.id,session.identity.model);return;
   }
   onDevice(verified,plugin.id,session.identity.model);
   this.publish({state:'idle',message:'Vehicle identity and telemetry verified. Tap Connect to associate it.'});
  }catch(e){if(!abort.signal.aborted){this.publish({state:'error',message:e instanceof Error?e.message:'Browser Bluetooth verification failed'});throw e;}}
  finally{if(!adopted){await session?.close().catch(()=>{});await link?.disconnect().catch(()=>{});}if(this.abort===abort){this.abort=undefined;this.stopScan=undefined;}}
 }
 endScan(){this.stopScan?.();this.stopScan=undefined;if(this.scanTimer)clearTimeout(this.scanTimer);this.scanTimer=undefined;}
 async pair(vehicleId:string,type:VehicleType,device:BLEDeviceInfo,pluginId:string){if(!canPairVehicle(vehicleId))throw new Error('Public sharing vehicles cannot have Bluetooth associations.');const p=this.registry.get(pluginId),hit=this.registry.identify(device,type);if(!p || p.simulator || hit?.plugin.id!==pluginId || !p.vehicleTypes.includes(type))throw new Error('This device is not supported for the selected vehicle type.');const previous=this.links.get(vehicleId);
 const generation=this.generation;
 const staged=!previous&&pluginId==='xiaomi-m365-v1'&&this.claimAccountKey?await this.claimAccountKey(vehicleId):undefined;
 if(generation!==this.generation||previous!==this.links.get(vehicleId))throw new Error('Connection cancelled');
 const a:Association={schema:1,vehicleId,vehicleType:type,device,pluginId,
   credentials:staged?{miToken:staged.miToken}:this.discoveryCredentials.get(device.id) ?? {},
   identity:{model:hit.detection.model || p.manufacturer,serial:staged?.serial},
   associatedAt:staged?.associatedAt??Date.now()};await this.disconnect();this.manual=false;this.target=a;try{await this.connect(a,true);a.identity=this.session!.identity;this.links.set(vehicleId,a);await this.storage.save([...this.links.values()]);this.publish({message:'Vehicle associated with Velunivo. No OS bonding was requested.'});}catch(e){if(previous)this.links.set(vehicleId,previous);else this.links.delete(vehicleId);await this.drop(false);this.publish({state:'error',message:e instanceof Error?e.message:'Could not connect'});throw e;}}
 private async connect(a:Association,permission=false){if(this.inflight)return this.inflight;const run=this.connectOnce(a,permission);this.inflight=run;try{await run;}finally{if(this.inflight===run)this.inflight=undefined;}}
 private async connectOnce(a:Association,permission:boolean){if(!canPairVehicle(a.vehicleId))throw new Error('Public sharing vehicles cannot connect to Bluetooth.');this.endScan();if(!a.simulated)this.observe();const generation=++this.generation;const abort=new AbortController();this.abort=abort;this.publish({state:this.attempt?'reconnecting':'connecting',message:'Connecting to vehicle…',rePairRequired:this.rePairNeeded.has(a.vehicleId),vehicleId:a.vehicleId,device:a.device,pluginId:a.pluginId,simulated:a.simulated,fields:this.snapshot.vehicleId===a.vehicleId && !!this.snapshot.simulated===!!a.simulated?this.snapshot.fields:{},extensions:{}});let link:BLELink|undefined;const credentials={...a.credentials};try{if(!a.simulated)await this.transport.ready(permission);link=a.simulated?{device:a.device,hasCharacteristic:async()=>true,write:async()=>{},monitor:()=>()=>{},onDisconnect:()=>()=>{},disconnect:async()=>{},readRSSI:async()=>-50}:await this.transport.connect(a.device,abort.signal);if(generation!==this.generation){await link.disconnect();throw new Error('Connection cancelled');}this.link=link;const plugin=this.registry.get(a.pluginId);if(!plugin || !plugin.vehicleTypes.includes(a.vehicleType))throw new Error('Unsupported vehicle protocol');this.publish({state:'authenticating',capabilities:plugin.capabilities});const opened=await openWithApprovalRetry(plugin,link,this.transport,{signal:abort.signal,shfwStorage:this.shfwStorage,random:this.random,credentials,phase:message=>{if(generation===this.generation)this.publish({message});},emit:update=>{if(generation===this.generation){const fields=normalize(update,plugin.capabilities.fields,this.snapshot.fields);this.publish({fields,extensions:{...this.snapshot.extensions,...update.extensions}});}}},next=>{link=next;this.link=next;});link=opened.link;const session=opened.session;if(generation!==this.generation){await session.close();throw new Error('Connection cancelled');}this.disconnectListener=link.onDisconnect(()=>{void this.lostConnection(generation);});this.session=session;if(a.identity.serial && session.identity.serial!==a.identity.serial)throw new Error('That is a different vehicle. Choose the originally paired vehicle.');if(!a.simulated && this.links.get(a.vehicleId)===a && JSON.stringify(credentials)!==JSON.stringify(a.credentials)){const updated={...a,credentials,identity:session.identity};await this.storage.save([...this.links.values()].map(v=>v===a?updated:v));a.credentials=credentials;a.identity=session.identity;}else a.credentials=credentials;if(generation!==this.generation){await session.close();throw new Error('Connection cancelled');}this.rePairNeeded.delete(a.vehicleId);this.grantNeeded.delete(a.vehicleId);this.attempt=0;this.publish({state:'connected',message:a.simulated?'SIMULATED telemetry — no Bluetooth vehicle':'Connected',connectedAt:Date.now(),rePairRequired:false,capabilities:session.capabilities});}catch(e){if(generation===this.generation){if(e instanceof MissingBLEGrantError){this.grantNeeded.add(a.vehicleId);this.manual=true;}if(e instanceof SavedPairingRejectedError){this.manual=true;this.rePairNeeded.add(a.vehicleId);}await this.drop(false);this.publish({state:'error',rePairRequired:this.rePairNeeded.has(a.vehicleId),message:e instanceof Error?e.message:'Bluetooth connection failed'});}throw e;}}
 private lostConnection(generation:number){
  if(generation!==this.generation)return;
  this.loseLink(true);
  this.schedule(!!this.transport.reconnectOnWake);
 }
 // Adapter and peripheral events may arrive in either order. Publish the
 // first loss synchronously, before iOS suspends the app or closes the link.
 private loseLink(temporary:boolean,message?:string){
  const wasConnected=!this.manual&&this.snapshot.state==='connected'&&!this.snapshot.simulated;
  const lostAt=temporary?(this.snapshot.linkLostAt??(wasConnected?Date.now():undefined)):undefined;
  if(wasConnected){
   for(const fn of this.lossListeners){try{fn();}catch{/* Alerts must not interfere with reconnect. */}}
  }
  const closing=this.drop(false);
  const drain=this.draining?Promise.all([this.draining,closing]).then(()=>{}):closing;
  this.draining=drain;
  void drain.then(()=>{if(this.draining===drain)this.draining=undefined;});
  this.publish({state:message?'error':'disconnected',linkLostAt:lostAt,
   message:message??'Vehicle disconnected. GPS guidance continues.'});
 }
 private schedule(immediate=false){
  if(this.adapterBlocked||this.snapshot.state==='connected'||!this.target||!this.consumers.size||
     this.manual||!this.autoReconnect||this.retry)return;
  const generation=this.generation;
  if(this.draining||this.inflight){
   if(this.draining||immediate){
    void Promise.allSettled([this.draining,this.inflight]).then(()=>{
     if(generation===this.generation)this.schedule(immediate);
    });
   }
   return;
  }
  const connect=()=>{
   this.retry=undefined;
   if(this.adapterBlocked||this.manual||!this.autoReconnect||!this.consumers.size||
      generation!==this.generation||!this.target||this.inflight)return;
   void this.connect(this.target).catch(()=>this.schedule());
  };
  // Hand a pending connection to CoreBluetooth during this wake. A JS
  // timer alone may not fire again until the phone is unlocked.
  if(immediate){connect();return;}
  this.publish({state:'reconnecting',message:'Waiting to reconnect. GPS guidance continues.'});
  this.retry=setTimeout(connect,Math.min(30000,1000*2**Math.min(this.attempt++,5)));
 }
 acquire(vehicleId:string){if(!canPairVehicle(vehicleId))return()=>{};const token=Symbol();this.consumers.add(token);const a=this.target?.simulated && this.target.vehicleId===vehicleId?this.target:this.links.get(vehicleId);if(a && (this.target?.vehicleId!==vehicleId || !this.manual)){this.target=a;this.manual=false;if(this.snapshot.state!=='connected' || this.snapshot.vehicleId!==vehicleId || !!this.snapshot.simulated!==!!a.simulated)void (a.simulated?this.connect(a):this.reconnect(vehicleId)).catch(()=>this.schedule());}return()=>{this.consumers.delete(token);if(!this.consumers.size){if(this.retry)clearTimeout(this.retry);this.retry=undefined;const dropped=this.drop(false),after=this.generation;void dropped.then(()=>{if(after===this.generation&&!this.consumers.size)this.publish({state:'disconnected',linkLostAt:undefined,message:'Ride ended · disconnected'});});}};}
 /** Only an explicit tap may restore a lost browser grant. Keep the approved scooter token. */
 async reconnectFromUser(vehicleId:string){
  const a=this.links.get(vehicleId);if(!a)throw new Error('No associated Bluetooth vehicle');
  if(!this.grantNeeded.has(vehicleId) || !this.transport.chooseDevice)return this.reconnect(vehicleId);
  const plugin=this.registry.get(a.pluginId)!;
  // Must invoke the chooser before any await to retain user activation.
  const chosen=this.transport.chooseDevice([...plugin.services],plugin.manufacturerFilters);
  const device=await chosen;await this.disconnect();const previous=a.device;a.device={...device,verifiedProtocol:a.pluginId};
  try{this.manual=false;this.target=a;await this.connect(a);if(a.identity.serial && this.session?.identity.serial!==a.identity.serial)throw new Error('That is a different vehicle. Choose the originally paired vehicle.');await this.storage.save([...this.links.values()]);}
  catch(e){a.device=previous;await this.disconnect();throw e;}
 }
 private automaticApproval=new WeakSet<Association>();
 private replacing?:{vehicleId:string;promise:Promise<void>};
 /** The settings button, notification and automatic approval window share one handshake. */
 async pairAgain(vehicleId:string,automatic=false){
  if(this.replacing){
   if(this.replacing.vehicleId===vehicleId)return this.replacing.promise;
   throw new Error('Another vehicle is pairing.');
  }
  const promise=this.replaceRejectedPairing(vehicleId,automatic);
  this.replacing={vehicleId,promise};
  try{await promise;}finally{if(this.replacing?.promise===promise)this.replacing=undefined;}
 }
 private async replaceRejectedPairing(vehicleId:string,automatic:boolean){
  const previous=this.links.get(vehicleId);if(!previous)throw new Error('No associated Bluetooth vehicle');
  if(automatic&&(!this.autoReconnect||!this.rePairNeeded.has(vehicleId)||this.snapshot.vehicleId!==vehicleId||
   this.snapshot.device?.id!==previous.device.id||!previous.identity.serial||previous.simulated||!previous.credentials||!Object.keys(previous.credentials).length||this.automaticApproval.has(previous)))return;
  if(automatic)this.automaticApproval.add(previous);
  const before=this.generation;
  await this.disconnect();if(this.inflight)await this.inflight.catch(()=>{});
  if(this.generation!==before+1||this.links.get(vehicleId)!==previous||(automatic&&!this.autoReconnect))throw new Error('Connection cancelled');
  const candidate:Association={...previous,credentials:{}};this.target=candidate;this.manual=false;
  try{await this.connect(candidate,!automatic);if(this.target!==candidate||this.links.get(vehicleId)!==previous)throw new Error('Connection cancelled');if(previous.identity.serial && this.session?.identity.serial!==previous.identity.serial)throw new Error('That is a different vehicle. Choose the originally paired vehicle.');candidate.identity=this.session!.identity;candidate.associatedAt=Date.now();await this.storage.save([...this.links.values()].map(a=>a.vehicleId===vehicleId?candidate:a));this.links.set(vehicleId,candidate);this.discoveryCredentials.set(candidate.device.id,candidate.credentials!);this.publish({rePairRequired:false});}
  catch(e){if(this.target!==candidate||this.links.get(vehicleId)!==previous)throw e;await this.disconnect();this.target=previous;this.rePairNeeded.add(vehicleId);this.publish({state:'error',rePairRequired:true,message:e instanceof Error?e.message:'Connection failed.'});throw e;}
 }
 async reconnect(vehicleId:string){
  if(this.reconnecting?.vehicleId===vehicleId)return this.reconnecting.promise;
  const promise=this.reconnectOnce(vehicleId);this.reconnecting={vehicleId,promise};
  try{await promise;}finally{if(this.reconnecting?.promise===promise)this.reconnecting=undefined;}
 }
 private async reconnectOnce(vehicleId:string){if(this.rePairNeeded.has(vehicleId))throw new SavedPairingRejectedError('Your scooter pairing has changed. Close other scooter apps and pair again to update the saved connection.');const a=this.links.get(vehicleId);if(!a)throw new Error('No associated Bluetooth vehicle');if(this.snapshot.state==='connected' && this.snapshot.vehicleId===vehicleId && !this.snapshot.simulated)return;this.manual=false;this.target=a;if(this.inflight)await this.inflight.catch(()=>{});if(this.snapshot.state==='connected' && this.snapshot.vehicleId===vehicleId && !this.snapshot.simulated)return;await this.drop(false);await this.connect(a);}

 private lockGeneration=0;
 async setLocked(vehicleId:string,locked:boolean,allowed?:()=>boolean,automatic=false){
  const session=this.session,connection=this.snapshot.connectedAt;
  if(this.snapshot.vehicleId!==vehicleId||this.snapshot.state!=='connected'||this.snapshot.simulated||!session?.setLocked)
    throw new Error('Connect a supported vehicle first.');
  const generation=++this.lockGeneration,expires=Date.now()+8000;
  const current=()=>this.session===session&&generation===this.lockGeneration&&this.snapshot.state==='connected'&&
    this.snapshot.connectedAt===connection&&this.snapshot.vehicleId===vehicleId&&Date.now()<=expires&&(!allowed||allowed());
  if(this.snapshot.controlLimits===null&&this.controlStore&&session.identity.serial)
    await this.controlStore(session.identity.serial).open();
  if(!current()||this.snapshot.controlLimits===null)throw new Error('Connection cancelled');
  const limit=lockLimit(this.snapshot,locked,automatic);
  const eligible=()=>current()&&this.snapshot.controlLimits!==null&&lockLimit(this.snapshot,locked,automatic)===limit;
  // A background tap can arrive after the ordinary polling timer was frozen.
  // Refresh only on this connection, then re-check the session and the request.
  if(!lockSpeedAllowed(this.snapshot,Date.now(),locked,automatic)&&session.refreshTelemetry)
    await session.refreshTelemetry();
  if(!eligible())throw new Error('Connection cancelled');
  if(!lockSpeedAllowed(this.snapshot,Date.now(),locked,automatic))throw new Error(LOCK_SPEED_HINT);
  const recentSpeed=()=>eligible()&&lockSpeedAllowed(this.snapshot,Date.now(),locked,automatic)&&
    Date.now()-this.snapshot.fields.speed!.timestamp<=3000;
  await session.setLocked(locked,eligible,limit,recentSpeed);
 }
 async disconnect(){this.manual=true;this.endScan();if(this.retry)clearTimeout(this.retry);this.retry=undefined;await this.drop(false);this.publish({state:'disconnected',message:'Disconnected'});}
 private async drop(_unused:boolean){++this.generation;this.abort?.abort();this.abort=undefined;this.disconnectListener?.();this.disconnectListener=undefined;const session=this.session,link=this.link;this.session=undefined;this.link=undefined;await session?.close().catch(()=>{});await link?.disconnect().catch(()=>{});}
 async forget(vehicleId:string){for(const key of this.telemetryCache.keys())if(key.startsWith(vehicleId+':'))this.telemetryCache.delete(key);if(this.target?.vehicleId===vehicleId){await this.disconnect();this.target=undefined;}const next=[...this.links.values()].filter(a=>a.vehicleId!==vehicleId);await this.storage.save(next);const old=this.links.get(vehicleId);if(old)this.discoveryCredentials.delete(old.device.id);this.links.delete(vehicleId);this.rePairNeeded.delete(vehicleId);this.publish(this.snapshot.vehicleId===vehicleId?{vehicleId:undefined,device:undefined,pluginId:undefined,fields:{},extensions:{},simulated:false,rePairRequired:false,capabilities:undefined}:{});}
 async simulate(vehicleId:string,type:VehicleType){if(!canPairVehicle(vehicleId))throw new Error('Public sharing vehicles cannot have Bluetooth simulations.');const p=this.registry.get('simulator-v1');if(!p?.simulator || !p.vehicleTypes.includes(type))throw new Error('Simulator not installed');await this.disconnect();this.manual=false;this.target={schema:1,vehicleId,vehicleType:type,device:{id:'velunivo:simulator',name:'Developer simulator',rssi:-50,services:[]},pluginId:p.id,identity:{model:'SIMULATED'},associatedAt:Date.now(),simulated:true};await this.connect(this.target);}
 async stopSimulation(resumeReal=true){if(!this.target?.simulated)return;const id=this.target.vehicleId;await this.disconnect();this.target=resumeReal?this.links.get(id):undefined;this.manual=false;if(this.target && this.consumers.size)await this.connect(this.target);}
 /** Keep leased links while backgrounded. Returning from suspension also repairs a silently stale session. */
 foreground(){if(this.adapterBlocked||!this.target || !this.consumers.size || this.manual || !this.autoReconnect)return;if(this.snapshot.state!=='connected'){this.schedule();return;}const latest=Math.max(0,...Object.entries(this.snapshot.fields).filter(([field])=>field!=='signal').map(([,reading])=>reading?.timestamp ?? 0));if(!this.snapshot.simulated && Date.now()-latest>30000 && !this.refreshing && !this.inflight){this.refreshing=true;const target=this.target,generation=this.generation;void (async()=>{if(this.session?.refreshTelemetry){try{await this.session.refreshTelemetry();return;}catch{/* A real failed probe, rather than timestamp age alone, justifies reconnecting. */}}if(this.manual||this.target!==target||!this.consumers.size||generation!==this.generation)return;this.loseLink(true);this.schedule(true);})().catch(()=>this.schedule()).finally(()=>{this.refreshing=false;});}}

}

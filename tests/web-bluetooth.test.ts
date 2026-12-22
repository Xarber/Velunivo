import test from 'node:test';
import assert from 'node:assert/strict';
import {WebBLETransport,WebDevice,WebCharacteristic,WebBluetooth} from '../src/bluetooth/webTransport';
import {NUS,TX,RX} from '../src/bluetooth/plugins/m365Packets';
function fixture(manufacturers:readonly {companyIdentifier:number;dataPrefix:readonly number[]}[]=[]){
 const callbacks=new Map<string,()=>void>(),writes:Uint8Array[]=[];let notification=false,choosers=0;const char:WebCharacteristic={startNotifications:async()=>{notification=true;},stopNotifications:async()=>{notification=false;},writeValueWithoutResponse:async bytes=>{assert.equal(notification,true);writes.push(bytes);},addEventListener:(e,fn)=>{callbacks.set(e,fn);},removeEventListener:e=>{callbacks.delete(e);}};
 const device:WebDevice={id:'granted',name:'Renamed Pro 2',gatt:{connected:false,connect:async()=>{device.gatt!.connected=true;},disconnect:()=>{device.gatt!.connected=false;callbacks.get('gattserverdisconnected')?.();},getPrimaryService:async service=>{if(service!==NUS)throw Object.assign(new Error('No service'),{name:'NotFoundError'});return {getCharacteristic:async id=>{assert.ok([RX,TX].includes(id));return char;}};}},addEventListener:(e,fn)=>{callbacks.set(e,fn);},removeEventListener:e=>{callbacks.delete(e);}};
 const api:WebBluetooth={requestDevice:async options=>{choosers++;assert.deepEqual(options,{filters:[...options.optionalServices.map(s=>({services:[s]})),...manufacturers.map(m=>({manufacturerData:[{companyIdentifier:m.companyIdentifier,dataPrefix:Uint8Array.from(m.dataPrefix)}]}))],optionalServices:options.optionalServices});return device;},getDevices:async()=>[device]};const transport=new WebBLETransport(()=>api,()=>true);
 return {transport,api,device,char,writes,callbacks,get choosers(){return choosers;}};
}
test('browser chooser starts synchronously, filters services and never fabricates advertisement/RSSI proof',async()=>{const f=fixture();const chosen=f.transport.chooseDevice([NUS]);assert.equal(f.choosers,1);const info=await chosen;assert.equal(info.rssi,null);assert.equal(info.manufacturerData,undefined);assert.equal(info.verifiedProtocol,undefined);await f.transport.ready(false);assert.equal(f.choosers,1);});
test('GATT notifications precede serialized chunk writes, copy DataView slices, and clean up on disconnect',async()=>{const f=fixture(),info=await f.transport.chooseDevice([NUS]),link=await f.transport.connect(info);const received:Uint8Array[]=[];let losses=0;link.onDisconnect(()=>losses++);link.monitor(NUS,RX,bytes=>received.push(bytes),e=>assert.fail(e));const data=Uint8Array.from({length:45},(_,i)=>i);await Promise.all([link.write(NUS,TX,data),link.write(NUS,TX,Uint8Array.of(99))]);assert.deepEqual(f.writes.map(w=>w.length),[20,20,5,1]);assert.equal(f.writes.at(-1)![0],99);const buffer=Uint8Array.of(88,1,2,77);f.char.value=new DataView(buffer.buffer,1,2);f.callbacks.get('characteristicvaluechanged')!();buffer[1]=9;assert.deepEqual(received,[Uint8Array.of(1,2)]);assert.equal(await link.readRSSI(),null);await link.disconnect();assert.equal(losses,1);assert.equal(f.callbacks.has('characteristicvaluechanged'),false);await assert.rejects(link.write(NUS,TX,data),/disconnected/);});
test('reconnect uses recalled browser grants without opening a chooser, revoked permissions need explicit reselection',async()=>{const f=fixture();const info={id:f.device.id,name:f.device.name!,rssi:null,services:[NUS]};await (await f.transport.connect(info)).disconnect();assert.equal(f.choosers,0);f.api.getDevices=async()=>[];const revoked=new WebBLETransport(()=>f.api,()=>true);await assert.rejects(revoked.connect(info),/permission/);assert.equal(f.choosers,0);});
test('insecure and unsupported browsers fail without prompting',async()=>{const f=fixture();await assert.rejects(new WebBLETransport(()=>f.api,()=>false).chooseDevice([NUS]),/HTTPS/);await assert.rejects(new WebBLETransport(()=>undefined,()=>true).ready(true),/Bluefy/);assert.equal(f.choosers,0);});
test('notification setup failure rejects writes; older browsers can use writeValue fallback',async()=>{const f=fixture();f.char.startNotifications=async()=>{throw new Error('denied');};const link=await f.transport.connect(await f.transport.chooseDevice([NUS]));let failed=false;link.monitor(NUS,RX,()=>{},()=>{failed=true;});await assert.rejects(link.write(NUS,TX,Uint8Array.of(1)),/denied/);assert.equal(failed,true);await link.disconnect();const old=fixture();old.char.writeValue=old.char.writeValueWithoutResponse;delete old.char.writeValueWithoutResponse;const fallback=await old.transport.connect(await old.transport.chooseDevice([NUS]));fallback.monitor(NUS,RX,()=>{},e=>assert.fail(e));await fallback.write(NUS,TX,Uint8Array.of(1));assert.equal(old.writes.length,1);await fallback.disconnect();});
import {createBrowserAssociationStorage} from '../src/bluetooth/browserAssociations';
import {Association} from '../src/bluetooth/types';
test('browser associations persist across reload, forget removes them and malformed data is ignored',async()=>{
 const values=new Map<string,string>(),storage={getItem:async(k:string)=>values.get(k) ?? null,setItem:async(k:string,v:string)=>{values.set(k,v);}};
 const association:Association={schema:1,vehicleId:'personal',vehicleType:'electric_scooter',pluginId:'xiaomi-m365-v1',identity:{model:'M365',serial:'fixture'},associatedAt:1000,device:{id:'granted',name:'Renamed Pro 2',services:[NUS],rssi:null,verifiedProtocol:'xiaomi-m365-v1'}};
 await createBrowserAssociationStorage(storage).save([association]);assert.deepEqual(JSON.parse(JSON.stringify(await createBrowserAssociationStorage(storage).load())),[association]);await createBrowserAssociationStorage(storage).save([]);assert.deepEqual(await createBrowserAssociationStorage(storage).load(),[]);
 assert.deepEqual(await createBrowserAssociationStorage({...storage,getItem:async()=>'{bad'}).load(),[]);assert.deepEqual(await createBrowserAssociationStorage({...storage,getItem:async()=>'[{"schema":1,"device":{}},null]'}).load(),[]);
 await assert.rejects(createBrowserAssociationStorage({...storage,setItem:async()=>{throw new Error('storage denied');}}).save([association]),/storage denied/);
});
import {BluetoothVehicleBridge} from '../src/bluetooth/bridge';
import {PluginRegistry} from '../src/bluetooth/registry';
import {XiaomiM365Plugin} from '../src/bluetooth/plugins/XiaomiM365Plugin';
test('browser GATT, real protocol and browser persistence integrate through discovery, pairing and reload reconnect',async()=>{
 const f=fixture(XiaomiM365Plugin.manufacturerFilters),values=new Map<string,string>(),storage=createBrowserAssociationStorage({getItem:async k=>values.get(k) ?? null,setItem:async(k,v)=>{values.set(k,v);}});
 f.char.writeValueWithoutResponse=async packet=>{assert.equal(packet[4],1,'read-only protocol');const reg=packet[5],data=new Uint8Array(packet[6]);if(reg===0x10)data.set(Buffer.from('12345/12345678'));if(reg===0xb4){const v=new DataView(data.buffer);v.setUint16(0,65,true);v.setInt16(2,18000,true);}const body=[data.length+2,0x23,1,reg,...data],crc=body.reduce((sum,n)=>sum+n,0)^0xffff,wire=Uint8Array.from([0x55,0xaa,...body,crc&255,crc>>>8&255]);f.char.value=new DataView(wire.buffer);f.callbacks.get('characteristicvaluechanged')?.();};
 const registry=new PluginRegistry().register(XiaomiM365Plugin),bridge=new BluetoothVehicleBridge(registry,f.transport,storage,n=>new Uint8Array(n));const candidates:Parameters<typeof bridge.pair>[2][]=[];
 await bridge.discover('electric_scooter',d=>candidates.push(d));assert.equal(candidates.length,1);await bridge.pair('personal','electric_scooter',candidates[0],XiaomiM365Plugin.id);assert.equal(bridge.getSnapshot().fields.batteryPercent?.value,65);assert.equal(bridge.getSnapshot().fields.speed?.value,5);assert.equal(bridge.getSnapshot().fields.speed?.source,'vehicle');assert.equal(bridge.getSnapshot().fields.signal,undefined);await bridge.disconnect();
 const reboot=new BluetoothVehicleBridge(registry,new WebBLETransport(()=>f.api,()=>true),storage,n=>new Uint8Array(n));await reboot.initialize();assert.equal(reboot.association('personal')?.identity.serial,'12345/12345678');await reboot.reconnect('personal');assert.equal(f.choosers,1,'reconnect does not open another chooser');assert.equal(reboot.getSnapshot().fields.batteryPercent?.value,65);await reboot.forget('personal');assert.deepEqual(await storage.load(),[]);
});

test('Xiaomi chooser carries observed Pro 2 manufacturer filters without accepting all devices or requiring a name',async()=>{const f=fixture(XiaomiM365Plugin.manufacturerFilters);const info=await f.transport.chooseDevice([NUS],XiaomiM365Plugin.manufacturerFilters);assert.equal(info.verifiedProtocol,undefined);assert.equal(info.discoverySource,'web-gatt');assert.ok(XiaomiM365Plugin.manufacturerFilters?.some(m=>m.companyIdentifier===0x424e && m.dataPrefix.join(',')==='40'));assert.ok(XiaomiM365Plugin.manufacturerFilters?.some(m=>m.companyIdentifier===0x434e && m.dataPrefix.join(',')==='0,40'));});

test('service discovery distinguishes missing characteristics from radio or permission failures',async()=>{
 for(const kind of ['NotFoundError','NetworkError','SecurityError']){const f=fixture();f.device.gatt!.getPrimaryService=async()=>{const error=new Error('Service discovery failed');error.name=kind;throw error;};const link=await f.transport.connect(await f.transport.chooseDevice([NUS]));if(kind==='NotFoundError')assert.equal(await link.hasCharacteristic(NUS,TX),false);else await assert.rejects(link.hasCharacteristic(NUS,TX),/Service discovery failed/);await link.disconnect();}
});

test('connection timeout immediately disconnects the pending radio operation and cleans a late connection',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture();let finish!:()=>void,disconnects=0;f.device.gatt!.connect=()=>new Promise<void>(resolve=>{finish=()=>{f.device.gatt!.connected=true;resolve();};});f.device.gatt!.disconnect=()=>{disconnects++;f.device.gatt!.connected=false;};const pending=f.transport.connect(await f.transport.chooseDevice([NUS]));const failure=assert.rejects(pending,/connection timed out/);await Promise.resolve();await Promise.resolve();t.mock.timers.tick(45000);await failure;assert.equal(disconnects,1,'timeout must stop the radio operation immediately');finish();await Promise.resolve();await Promise.resolve();assert.equal(disconnects,2,'late success must not leave an orphan connection');assert.equal(f.device.gatt!.connected,false);
});
test('disconnect waits for the real browser event before a fresh connection and never reopens the chooser',async()=>{const f=fixture();const info=await f.transport.chooseDevice([NUS]),link=await f.transport.connect(info);let finish!:()=>void;f.device.gatt!.disconnect=()=>{finish=()=>{f.device.gatt!.connected=false;f.callbacks.get('gattserverdisconnected')?.();};};let done=false;const closing=link.disconnect().then(()=>{done=true;});await Promise.resolve();assert.equal(done,false);assert.equal(f.device.gatt!.connected,true);finish();await closing;assert.equal(done,true);await f.transport.connect(info);assert.equal(f.choosers,1);});
test('missing browser grant stops retries but an explicit reconnect preserves the association',async()=>{const f=fixture(XiaomiM365Plugin.manufacturerFilters),storage=createBrowserAssociationStorage({getItem:async()=>null,setItem:async()=>{}});let saved:Association[]=[];storage.load=async()=>saved;storage.save=async a=>{saved=a;};const registry=new PluginRegistry().register(XiaomiM365Plugin);const bridge=new BluetoothVehicleBridge(registry,f.transport,storage,n=>new Uint8Array(n).fill(3));const device={id:'granted',name:'Renamed Pro 2',rssi:null,services:[NUS],verifiedProtocol:XiaomiM365Plugin.id};const callbacks=f.callbacks;f.char.writeValueWithoutResponse=async bytes=>{const reg=bytes[5],size=bytes[6],data=new Uint8Array(size);if(reg===16)data.set(Buffer.from('12345/12345678'));if(reg===0xb4)new DataView(data.buffer).setUint16(0,65,true);const body=Uint8Array.from([data.length+2,0x23,1,reg,...data]),crc=body.reduce((s,b)=>s+b,0)^65535;const response=Uint8Array.from([0x55,0xaa,...body,crc&255,crc>>>8]);f.char.value=new DataView(response.buffer);callbacks.get('characteristicvaluechanged')?.();};await bridge.pair('personal','electric_scooter',device,XiaomiM365Plugin.id);await bridge.disconnect();const reboot=new BluetoothVehicleBridge(registry,new WebBLETransport(()=>({...f.api,getDevices:async()=>[]}),()=>true),storage,n=>new Uint8Array(n).fill(3));await reboot.initialize();await assert.rejects(reboot.reconnect('personal'),/permission/);assert.equal(saved.length,1);await reboot.reconnectFromUser('personal');assert.equal(reboot.getSnapshot().state,'connected');assert.equal(saved.length,1);await reboot.disconnect();});

test('web discovery calls the chooser first, then accepts a staged key only for the matching verified serial',async()=>{
  for(const match of [true,false]){
    const f=fixture(XiaomiM365Plugin.manufacturerFilters);
    let probe=0;
    const plugin={...XiaomiM365Plugin,open:async(...args:Parameters<typeof XiaomiM365Plugin.open>)=>{
      probe++;
      assert.equal(args[1].credentials?.miToken,'de'.repeat(12));
      return {identity:{serial:match?'serial-1':'other',model:'test'},capabilities:XiaomiM365Plugin.capabilities,close:async()=>{}};
    }};
    const registry=new PluginRegistry().register(plugin);
    let stored:Association[]=[];
    const bridge=new BluetoothVehicleBridge(registry,f.transport,{load:async()=>stored,save:async v=>{stored=v;}},
      n=>new Uint8Array(n),undefined,async vehicleId=>{
        assert.equal(f.choosers,1);
        return {vehicleId,serial:'serial-1',miToken:'de'.repeat(12),associatedAt:42};
      });
    const discovery=bridge.discover('electric_scooter',()=>{},'personal');
    if(match){
      await discovery;
      assert.equal(stored[0].associatedAt,42);
      assert.equal(stored[0].device.id,'granted');
      assert.equal(stored[0].credentials?.miToken,'de'.repeat(12));
    }else{
      await assert.rejects(discovery,/different vehicle/);
      assert.equal(stored.length,0);
      assert(!bridge.association('personal'));
    }
    assert.equal(probe,1);
    await bridge.disconnect();
  }
});

test('browser-local credential migration is encrypted, survives reload and never erases a damaged envelope',async()=>{
  const {browserVault}=await import('../src/bluetooth/browserKeyVault');
  const get=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const master=await get();
  const testVault=()=>browserVault(async()=>master);
  const credentials={miToken:'ab'.repeat(12)};
  let raw=JSON.stringify([{schema:1,vehicleId:'my-scooter',pluginId:XiaomiM365Plugin.id,device:{id:'local'},credentials}]);
  const storage={getItem:async()=>raw,setItem:async(_:string,next:string)=>{raw=next;}};
  const records=await createBrowserAssociationStorage(storage,testVault()).load();
  assert.equal(records.length,1);
  assert(!raw.includes(credentials.miToken));
  const first=raw;
  const reloaded=createBrowserAssociationStorage(storage,testVault());
  assert.deepEqual((await reloaded.load())[0].credentials,credentials);
  await reloaded.save(records);
  assert.notEqual(raw,first);
  await assert.rejects(createBrowserAssociationStorage(storage,browserVault(get)).load());
  raw=raw.slice(0,20)+(raw[20]==='a'?'b':'a')+raw.slice(21);
  const corrupted=raw;
  await assert.rejects(reloaded.load());
  assert.equal(raw,corrupted);
  await reloaded.save([]);
  assert.deepEqual(await reloaded.load(),[]);
});

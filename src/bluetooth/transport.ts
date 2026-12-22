import {boundedSignal} from './plugins/proximityMonitor';
import {nativeConnectOptions,abortableNativeConnect} from './nativeConnection';
import {diagnostic,verboseDiagnostic,verboseDiagnosticsEnabled} from '../core/diagnosticEvents';
import { PermissionsAndroid, Platform, AppState } from 'react-native';
import { BleManager, Device, BleErrorCode } from '@sfourdrinier/react-native-ble-plx';
import {nativeOperations} from './nativeOperations';
import { BLEDeviceInfo, BLELink, BLETransport, AdapterState } from './types';
let signalSequence=0;
const decode=(value:string|null|undefined)=>value?Uint8Array.from(atob(value),c=>c.charCodeAt(0)):undefined;
const info=(d:Device):BLEDeviceInfo=>({id:d.id,name:d.localName || d.name,rssi:d.rssi,services:d.serviceUUIDs || [],manufacturerData:decode(d.manufacturerData),serviceData:d.serviceData?Object.fromEntries(Object.entries(d.serviceData).map(([k,v])=>[k,decode(v)!])):undefined,connectable:d.isConnectable ?? undefined});
export class NativeBLETransport implements BLETransport {
 readonly reconnectOnWake=Platform.OS==='ios';
 private readonly restorationListeners=new Set<()=>void>();
 observeRestoration(listener:()=>void){
   this.restorationListeners.add(listener);
   return ()=>{this.restorationListeners.delete(listener);};
 }
 private manager?:BleManager;getDiagnosticManager(){return this.get();}
 private get(){return this.manager ||= new BleManager(Platform.OS==='ios'?{restoreStateIdentifier:'app.velunivo.vehicle-central',restoreStateFunction:state=>{
   const count=state?.connectedPeripherals.length??0;
   diagnostic('bluetooth','ios-state-restored',{count});
   // The library reports restoration. The existing saved association and
   // bridge remain the sole authority for reconnecting and authentication.
   if(count)queueMicrotask(()=>this.restorationListeners.forEach(notify=>notify()));
 }}:{});}
 async ready(request:boolean){if(Platform.OS==='android'){const permissions=Number(Platform.Version)>=31?[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]:[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];for(const permission of permissions){if(!await PermissionsAndroid.check(permission)){if(!request || await PermissionsAndroid.request(permission)!==PermissionsAndroid.RESULTS.GRANTED)throw new Error('Bluetooth permission is denied. Allow it in device Settings to connect.');}}}
 const manager=this.get();let state=await manager.state();if(state==='Unknown' || state==='Resetting'){state=await new Promise<AdapterState>((resolve)=>{const timer=setTimeout(()=>{sub.remove();resolve('Unknown');},5000);const sub=manager.onStateChange(s=>{if(s!=='Unknown' && s!=='Resetting'){clearTimeout(timer);sub.remove();resolve(s);}},false);});}if(state!=='PoweredOn')throw new Error(state==='Unauthorized'?'Bluetooth permission is denied.':state==='Unsupported'?'Bluetooth needs a native device build; it is unavailable here.':'Bluetooth is turned off or unavailable.');}
 observeState(listener:(s:AdapterState)=>void){const sub=this.get().onStateChange(listener,false);return()=>sub.remove();}
 async scan(services:string[],listener:(d:BLEDeviceInfo)=>void,error:(e:Error)=>void){const m=this.get();await m.startDeviceScan(services.length?services:null,{allowDuplicates:true},(e,d)=>{if(e)error(new Error(e.message));else if(d)listener(info(d));});return()=>{void m.stopDeviceScan().catch(()=>{});};}
 async connect(device:BLEDeviceInfo,signal?:AbortSignal):Promise<BLELink>{const manager=this.get(),restored=await manager.isDeviceConnected(device.id)?(await manager.devices([device.id]))[0]:undefined,d=restored ?? await abortableNativeConnect(()=>manager.connectToDevice(device.id,nativeConnectOptions(Platform.OS==='ios',AppState.currentState!=='active')),()=>manager.cancelDeviceConnection(device.id),signal);try{await d.discoverAllServicesAndCharacteristics();if(verboseDiagnosticsEnabled())void (async()=>{const services=await d.services();for(const service of services.slice(0,24)){const characteristics=await d.characteristicsForService(service.uuid);verboseDiagnostic('bluetooth','exposed-service',{service:service.uuid,characteristics:characteristics.slice(0,24).map(c=>({uuid:c.uuid,readable:c.isReadable,writable:c.isWritableWithResponse,writeWithoutResponse:c.isWritableWithoutResponse,notifiable:c.isNotifiable,indicating:c.isIndicatable,notifying:c.isNotifying}))});}})().catch(error=>verboseDiagnostic('bluetooth','service-inspection-failed',{error:error instanceof Error?error.message:'Service inspection failed'}));if(Platform.OS==='android' && AppState.currentState==='active')await manager.enableBackgroundMode({notificationTitle:'Velunivo vehicle connected',notificationText:'Bluetooth telemetry and enabled vehicle controls'}).catch(()=>false);
 const operations=nativeOperations(d,id=>manager.cancelTransaction(id),Platform.OS==='ios');
 // A late cancellation of an old notification must never disconnect a new
 // connection to the same peripheral. Native cancellation is keyed by device.
 let detached=false,closing:Promise<void>|undefined;
 const close=async()=>{
  operations.close();
  if(!detached)await manager.cancelDeviceConnection(d.id).catch(()=>{});
  if(Platform.OS==='android')await manager.disableBackgroundMode().catch(()=>false);
 };
 return {device,hasCharacteristic:async(s,c)=>{try{return (await d.characteristicsForService(s)).some(x=>x.uuid.toLowerCase()===c);}catch(e){if((e as {errorCode?:number}).errorCode===BleErrorCode.ServiceNotFound)return false;throw e;}},write:operations.write,monitor:(s,c,receive,error)=>{let stopped=false;const sub=d.monitorCharacteristicForService(s,c,(e,value)=>{if(stopped||detached||closing)return;if(e)error(new Error(e.message));else if(value?.value)receive(decode(value.value)!);});operations.monitorStarted(s,c,()=>stopped||detached||!!closing,error);return()=>{stopped=true;sub.remove();};},onDisconnect:listener=>{
   let observing=true;
   const sub=manager.onDeviceDisconnected(d.id,e=>{
    if(!observing||detached)return;
    detached=true;operations.close();listener(e?new Error(e.message):undefined);
   });
   return()=>{observing=false;sub.remove();};
  },disconnect:()=>closing??=close(),readRSSI:()=>{
   const transaction='velunivo-signal-'+(++signalSequence);
   return boundedSignal(async()=>(await d.readRSSI(transaction)).rssi,()=>{void manager.cancelTransaction(transaction).catch(()=>{});});
  }};
 }catch(e){await manager.cancelDeviceConnection(d.id).catch(()=>{});throw e;}}
}
export const transport:BLETransport=new NativeBLETransport();

export const bluetoothAvailable=()=>true;

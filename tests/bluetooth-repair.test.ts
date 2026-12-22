import test from 'node:test';import assert from 'node:assert/strict';
import {BluetoothVehicleBridge} from '../src/bluetooth/bridge';import {PluginRegistry} from '../src/bluetooth/registry';
import {Association,BLETransport,BLEDeviceInfo,VehicleProtocolPlugin,SavedPairingRejectedError} from '../src/bluetooth/types';
function fixture(){let rejectSaved=false,failFresh=false,failSave=false,connects=0,opens=0;let stored:Association[]=[];
 const device:BLEDeviceInfo={id:'scooter',name:'Test',services:['service'],rssi:-50};
 const plugin:VehicleProtocolPlugin={id:'test',manufacturer:'Test',vehicleTypes:['electric_scooter'],models:['Test'],services:['service'],capabilities:{fields:[],commands:['readTelemetry'],authentication:'test',limitations:[]},detect:()=>({compatible:true,model:'Test'}),open:async(_link,ctx)=>{opens++;await new Promise(resolve=>setTimeout(resolve,2));if(ctx.credentials!.token&&rejectSaved)throw new SavedPairingRejectedError('rejected');if(!ctx.credentials!.token&&failFresh)throw new Error('Fresh registration failed');ctx.credentials!.token=rejectSaved?'replacement':'original';return {identity:{model:'Test',serial:'same'},capabilities:plugin.capabilities,close:async()=>{}};}};
 const transport:BLETransport={ready:async()=>{},observeState:()=>()=>{},scan:async()=>()=>{},connect:async()=>{connects++;return {device,hasCharacteristic:async()=>true,monitor:()=>()=>{},write:async()=>{},onDisconnect:()=>()=>{},disconnect:async()=>{},readRSSI:async()=>-50};}};
 const bridge=new BluetoothVehicleBridge(new PluginRegistry().register(plugin),transport,{load:async()=>stored,save:async a=>{if(failSave)throw new Error('Storage failed');stored=a;}},n=>new Uint8Array(n));
 return {bridge,device,get stored(){return stored;},get connects(){return connects;},get opens(){return opens;},reject:()=>{rejectSaved=true;},freshFailure:()=>{failFresh=true;},saveFailure:()=>{failSave=true;}};
}
test('rejected saved pairing stops automatic auth retries, re-pairs and persists replacement after verification',async()=>{const f=fixture();await f.bridge.pair('personal','electric_scooter',f.device,'test');await f.bridge.disconnect();f.reject();await assert.rejects(f.bridge.reconnect('personal'),SavedPairingRejectedError);assert.equal(f.bridge.getSnapshot().rePairRequired,true);const attempts=f.connects;await assert.rejects(f.bridge.reconnect('personal'),SavedPairingRejectedError);assert.equal(f.connects,attempts);await f.bridge.pairAgain('personal');assert.equal(f.stored[0].credentials!.token,'replacement');assert.equal(f.bridge.getSnapshot().state,'connected');assert.equal(f.bridge.getSnapshot().rePairRequired,false);await f.bridge.disconnect();});
test('failed re-pair or persistence never destroys the existing saved credentials',async()=>{for(const fail of ['freshFailure','saveFailure'] as const){const f=fixture();await f.bridge.pair('personal','electric_scooter',f.device,'test');await f.bridge.disconnect();f.reject();await assert.rejects(f.bridge.reconnect('personal'));f[fail]();await assert.rejects(f.bridge.pairAgain('personal'));assert.equal(f.stored[0].credentials!.token,'original');assert.equal(f.bridge.association('personal')!.credentials!.token,'original');assert.equal(f.bridge.getSnapshot().rePairRequired,true);if(fail==='freshFailure'){await f.bridge.forget('personal');assert.equal(f.bridge.association('personal'),undefined);}else await f.bridge.disconnect();}});

test('overlapping reconnects share one transport and authentication attempt',async()=>{const f=fixture();await f.bridge.pair('personal','electric_scooter',f.device,'test');await f.bridge.disconnect();const before=f.connects;await Promise.all(Array.from({length:8},()=>f.bridge.reconnect('personal')));assert.equal(f.connects,before+1);assert.equal(f.bridge.getSnapshot().state,'connected');await f.bridge.disconnect();});
test('reconnect persists newly issued credentials for an existing association',async()=>{const f=fixture();await f.bridge.pair('personal','electric_scooter',f.device,'test');await f.bridge.disconnect();f.bridge.association('personal')!.credentials={};await f.bridge.reconnect('personal');assert.equal(f.stored[0].credentials!.token,'original');assert.equal(f.bridge.getSnapshot().state,'connected');await f.bridge.disconnect();});
test('one rejected scooter, one approval attempt for a manual and automatic retry racing together',async()=>{
 const f=fixture();await f.bridge.pair('personal','electric_scooter',f.device,'test');
 await f.bridge.disconnect();f.reject();
 await assert.rejects(f.bridge.reconnect('personal'),SavedPairingRejectedError);
 const before=f.opens;f.bridge.autoReconnect=false;await f.bridge.pairAgain('personal',true);assert.equal(f.opens,before);
 f.bridge.autoReconnect=true;
 await Promise.all([f.bridge.pairAgain('personal',true),f.bridge.pairAgain('personal')]);
 assert.equal(f.opens,before+1);assert.equal(f.stored[0].credentials?.token,'replacement');
 await f.bridge.pairAgain('personal',true);assert.equal(f.opens,before+1);
});
test('an unsuccessful background repair keeps a visible refusal and never starts another approval loop',async()=>{
 const f=fixture();await f.bridge.pair('personal','electric_scooter',f.device,'test');
 await f.bridge.disconnect();f.reject();
 await assert.rejects(f.bridge.reconnect('personal'),SavedPairingRejectedError);
 f.freshFailure();
 await assert.rejects(f.bridge.pairAgain('personal',true));
 const before=f.opens;
 await f.bridge.pairAgain('personal',true);
 assert.equal(f.opens,before);
 assert.equal(f.bridge.getSnapshot().rePairRequired,true);
 assert.equal(f.stored[0].credentials!.token,'original');
 await assert.rejects(f.bridge.pairAgain('personal'));
 assert.equal(f.opens,before+1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeOperations,NativeWriteDevice} from '../src/bluetooth/nativeOperations';
const characteristic={uuid:'control',isNotifying:false,isWritableWithResponse:true,isWritableWithoutResponse:false};
function fixture(){const calls:string[]=[],cancelled:string[]=[];const c={...characteristic};const d:NativeWriteDevice={characteristicsForService:async()=>[{...c}],writeCharacteristicWithResponseForService:async()=>{calls.push('response');},writeCharacteristicWithoutResponseForService:async()=>{calls.push('no-response');}};return {d,c,calls,cancelled,operations:nativeOperations(d,async id=>{cancelled.push(id);},true,{timeout:100,poll:5})};}
test('native registration waits for enabled notifications and uses the characteristic-supported write type',async()=>{const f=fixture();let stopped=false;f.operations.monitorStarted('mi','control',()=>stopped,()=>{});const write=f.operations.write('mi','control',Uint8Array.of(1));await new Promise(r=>setTimeout(r,10));assert.deepEqual(f.calls,[]);f.c.isNotifying=true;await write;assert.deepEqual(f.calls,['response']);stopped=true;f.operations.close();});
test('native no-response writes are chunked, hung writes cancel their native transaction',async()=>{const f=fixture();f.c.isWritableWithoutResponse=true;await f.operations.write('mi','control',new Uint8Array(41));assert.deepEqual(f.calls,['no-response','no-response','no-response']);f.d.writeCharacteristicWithoutResponseForService=()=>new Promise(()=>{});await assert.rejects(f.operations.write('mi','control',Uint8Array.of(1)),/timed out/);assert.equal(f.cancelled.length,1);f.operations.close();});
test('native notification failure rejects registration rather than writing before the subscription',async()=>{const f=fixture();let error:Error|undefined;f.operations.monitorStarted('mi','control',()=>false,e=>{error=e;});await assert.rejects(f.operations.write('mi','control',Uint8Array.of(1)),/notifications/);assert.match(error?.message??'',/notifications/);assert.deepEqual(f.calls,[]);f.operations.close();});
test('closing native operations cancels active writes and prevents subsequent chunks',async()=>{const f=fixture();f.d.writeCharacteristicWithResponseForService=()=>new Promise(()=>{});const operation=f.operations.write('mi','control',new Uint8Array(40));await new Promise(r=>setTimeout(r,5));f.operations.close();assert.equal(f.cancelled.length,1);await assert.rejects(operation,/closed/);await assert.rejects(f.operations.write('mi','control',Uint8Array.of(1)),/closed/);});

test('a timed-out native write poisons only that transport session, preventing queued writes on a stuck radio',async()=>{const f=fixture();f.d.writeCharacteristicWithResponseForService=()=>new Promise(()=>{});const one=f.operations.write('mi','control',Uint8Array.of(1)),two=f.operations.write('mi','control',Uint8Array.of(2));await assert.rejects(one,/timed out/);await assert.rejects(two,/closed/);assert.equal(f.cancelled.length,1);});

import {responseDeadline} from '../src/bluetooth/responseDeadline';
test('overdue timer gives native data a single delivery turn after suspension',ctx=>{
 ctx.mock.timers.enable({apis:['setTimeout','Date'],now:10000});
 let expired=0;
 const stop=responseDeadline(1800,()=>{expired++;});
 ctx.mock.timers.tick(6000);assert.equal(expired,0);stop();
 ctx.mock.timers.tick(200);assert.equal(expired,0);
 responseDeadline(1800,()=>{expired++;});
 ctx.mock.timers.tick(6000);ctx.mock.timers.tick(101);assert.equal(expired,1);
 responseDeadline(1800,()=>{expired++;});
 ctx.mock.timers.tick(1800);assert.equal(expired,2);
});

// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import type {BLELink} from '../src/bluetooth/types';
import {NUS,RX} from '../src/bluetooth/plugins/m365Packets';
import {retainVehicleNotifications} from '../scripts/m365-inspection/persistentNotifications';

test('probe keeps one subscription across sequential requests and closes it on disconnect',async()=>{
 let starts=0,stops=0,emit:(v:Uint8Array)=>void=()=>{},disconnected:()=>void=()=>{};
 const base={device:{id:'fixture'},monitor(_s:string,_c:string,receive:(v:Uint8Array)=>void){starts++;emit=receive;return()=>{stops++}},onDisconnect(fn:()=>void){disconnected=fn;return()=>{}},async disconnect(){disconnected()},async write(){},async hasCharacteristic(){return true},async readRSSI(){return null}} as unknown as BLELink;
 const link=retainVehicleNotifications(base);const got:number[]=[];
 const a=link.monitor(NUS,RX,b=>got.push(b[0]),()=>{});emit(Uint8Array.of(1));a();
 const b=link.monitor(NUS,RX,v=>got.push(v[0]),()=>{});emit(Uint8Array.of(2));b();
 assert.deepEqual(got,[1,2]);assert.equal(starts,1);assert.equal(stops,0);
 await link.disconnect();assert.equal(stops,1);
});

test('probe propagates notification errors and does not start another failed subscription',async()=>{
 let starts=0,fail:(e:Error)=>void=()=>{};
 const base={device:{id:'fixture'},monitor(_s:string,_c:string,_receive:(v:Uint8Array)=>void,error:(e:Error)=>void){starts++;fail=error;return()=>{}},onDisconnect(){return()=>{}},async disconnect(){},async write(){},async hasCharacteristic(){return true},async readRSSI(){return null}} as unknown as BLELink;
 const link=retainVehicleNotifications(base);const errors:string[]=[];
 link.monitor(NUS,RX,()=>{},e=>errors.push(e.message));fail(new Error('notification failed'));
 link.monitor(NUS,RX,()=>{},e=>errors.push(e.message));await Promise.resolve();
 assert.equal(starts,1);assert.deepEqual(errors,['notification failed','notification failed']);
});

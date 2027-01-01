// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraSchedule} from '../src/core/cameraSchedule';
import type {CameraTarget} from '../src/core/camera';

const sample=(heading:number,dx=0)=>({position:[9+dx,45] as [number,number],heading});
function fixture(){
  const output:(CameraTarget|null)[]=[];
  let at=1000;
  let wake:{time:number;fire():void}|undefined;
  const camera=cameraSchedule(target=>output.push(target),()=>at,(delay,fire)=>{
    assert.equal(wake,undefined,'never owns two timers');
    wake={time:at+delay,fire};
    return ()=>{wake=undefined;};
  });
  function advance(time:number){
    at=time;
    if(wake&&wake.time<=time){const notify=wake.fire;wake=undefined;notify();}
  }
  return {advance,output,send:camera.update,reset:camera.reset,due:()=>wake?.time};
}
test('a standing camera never polls, bursts coalesce without extending the original deadline',()=>{
  const {send,advance,due,output}=fixture();
  const turn=(heading:number)=>send(sample(heading),'map',false,false);
  turn(0);turn(0);
  assert.equal(due(),undefined);
  assert.equal(output.length,1);
  advance(1100);turn(10);
  assert.equal(due(),2000);
  advance(1700);turn(25);
  assert.equal(due(),2000);
  advance(1999);assert.equal(output.length,1);
  advance(2000);assert.equal(output.at(-1)?.heading,25);
  advance(12000);
  assert.equal(due(),undefined);
  assert.equal(output.length,2);
});
test('a tiny genuine movement waits once, sensor noise cancels it and a rotation refits immediately',()=>{
  const {send,advance,due,output}=fixture();
  send(sample(359),'flat',false,false);
  advance(1200);send(sample(1),'flat',false,false);
  assert.equal(due(),3500);
  advance(1400);send(sample(359.05),'flat',false,false);
  assert.equal(due(),undefined);
  advance(3200);send(sample(359,.00001),'flat',false,false);
  advance(3500);
  assert.deepEqual(output.at(-1)?.position,sample(359,.00001).position);
  send(sample(359,.00001),'landscape',false,false);
  assert.equal(output.length,3);
  assert.equal(due(),undefined);
});
test('blur and unmount cancel work, then free recording and reduced motion stay immediate',()=>{
  const {send,advance,due,output,reset}=fixture();
  send(sample(15),'a',false,false);
  send(sample(90),'a',false,false);
  assert.ok(due());
  send(null,'a',false,false);send(null,'a',false,false);
  advance(5000);
  assert.equal(due(),undefined);
  assert.deepEqual(output.map(t=>t?.heading),[15,undefined]);
  send(sample(15),'a',true,false);
  send(sample(15.1),'a',true,false);
  send(sample(65),'a',true,false);
  assert.equal(output.length,4);
  assert.equal(output.at(-1)?.heading,65);
  send(sample(90),'a',false,true);
  assert.equal(output.at(-1)?.duration,0);
  send(sample(180),'a',false,true);
  assert.equal(due(),6000);
  reset();advance(6200);assert.equal(output.length,5);
});
test('home compass skips the waiting timer, preserves north dead zone and cancels delayed tracking',()=>{
  const {send,advance,due,output}=fixture();
  send(sample(90),'map',false,false);
  send(sample(15),'map',false,false);
  assert.ok(due());
  send(sample(359),'map',true,false);
  assert.equal(due(),undefined);
  advance(1100);
  send(sample(.3),'map',true,false);
  assert.equal(output.at(-1)?.heading,359);
  send(sample(80),'map',true,false);
  assert.equal(output.at(-1)?.heading,80);
  advance(3000);
  assert.deepEqual(output.map(t=>t?.heading),[90,359,80]);
});

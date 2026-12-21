// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {decodeObservedProfile} from '../scripts/m365-inspection/observedConfig';

test('research profile decoder keeps bytes, flags and scaling distinct',()=>{
 const words=Array(59).fill(0);words[0]=1234;words[16]=0x0a28;words[19]=0x0a02;words[20]=0x0e0e;words[21]=(1<<2)|(1<<7);words[22]=0x0805;words[33]=0;words[37]=0x0201;
 const result=decodeObservedProfile(words);
 assert.equal(result.curves.eco[0],12.34);assert.equal(result.values.sportsSpeed,40);assert.equal(result.values.sportsSmoothingMA,1000);
 assert.equal(result.values.motorStartSpeed,2);assert.equal(result.values.brakeBoost,10);assert.equal(result.values.brakeFlashDriving,111);
 assert.equal(result.values.dashSpeed,8);assert.equal(result.values.dashIdle,5);assert.equal(result.flags.alwaysOnHeadlight,true);assert.equal(result.flags.sportsSpeedBased,true);assert.equal(result.flags.dpcSmoothing,true);
 assert.equal(result.values.buttonSingle,1);assert.equal(result.values.buttonDouble,2);
 assert.throws(()=>decodeObservedProfile(words.slice(1)),/59 unsigned/);assert.throws(()=>decodeObservedProfile(Array(59)),/59 unsigned/);words[3]=65536;assert.throws(()=>decodeObservedProfile(words),/59 unsigned/);
});

test('research global decoder distinguishes Hall inputs, packed limits and scaled fields',async()=>{
 const {decodeObservedGlobal}=await import('../scripts/m365-inspection/observedConfig');
 const words=Array(77).fill(0);words[0]=3;words[64]=0x020f;words[66]=0xb737;words[67]=0xa622;words[71]=95;words[75]=0x3728;words[76]=0x40;
 const result=decodeObservedGlobal(words);
 assert.equal(result.values.selectedProfile,3);assert.equal(result.values.speedKd,15);assert.equal(result.values.speedLowerLimit,-2);
 assert.equal(result.values.minBrakeHall,55);assert.equal(result.values.maxBrakeHall,183);assert.equal(result.values.minThrottleHall,34);assert.equal(result.values.maxThrottleHall,166);
 assert.equal(result.values.wheelSize,9.5);assert.equal(result.values.cellMinVoltage,3.1);assert.equal(result.values.cellMaxVoltage,4.15);assert.equal(result.flags.noBrakeLightOnRelease,true);
 assert.throws(()=>decodeObservedGlobal(words.slice(1)),/77 unsigned/);assert.throws(()=>decodeObservedGlobal(Array(77)),/77 unsigned/);
});

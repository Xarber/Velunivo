// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildVerifiedWrite} from '../scripts/m365-inspection/settingsWrites';

const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(' ');

test('verified scalar writes use the observed SHFW word framing and ranges',()=>{
  assert.equal(hex(buildVerifiedWrite({field:'activeProfile',value:2},3)),'20 32 b2 02 00');
  assert.equal(hex(buildVerifiedWrite({field:'normalShutdownMinutes',value:29},30)),'20 32 f7 1d 00');
  assert.equal(hex(buildVerifiedWrite({field:'lockedShutdownMinutes',value:10},0)),'20 32 f8 0a 00');
  assert.equal(hex(buildVerifiedWrite({field:'wheelSizeInches',value:9.4},95)),'20 32 f9 5e 00');
  assert.throws(()=>buildVerifiedWrite({field:'wheelSizeInches',value:9.45},95));
  assert.throws(()=>buildVerifiedWrite({field:'normalShutdownMinutes',value:31},30));
  assert.throws(()=>buildVerifiedWrite({field:'activeProfile',value:0} as never,3));
});

test('profile light writes preserve every unrelated bit',()=>{
  assert.equal(hex(buildVerifiedWrite({field:'alwaysOnHeadlight',profile:3,value:true},0x00e2)),'20 32 8c e6 00');
  assert.equal(hex(buildVerifiedWrite({field:'alwaysOnHeadlight',profile:3,value:false},0x00e6)),'20 32 8c e2 00');
  assert.equal(hex(buildVerifiedWrite({field:'alwaysOnHeadlight',profile:1,value:true},0x0be2)),'20 32 16 e6 0b');
  assert.throws(()=>buildVerifiedWrite({field:'alwaysOnHeadlight',profile:4,value:true} as never,0));
});

test('motor-start has no verified write mapping',()=>{
  assert.throws(()=>buildVerifiedWrite({field:'motorStartSpeed',value:2} as never,2));
  assert.throws(()=>buildVerifiedWrite({field:'motorStartSpeed',value:0} as never,2));
});

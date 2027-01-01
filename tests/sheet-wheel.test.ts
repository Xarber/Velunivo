// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {sheetBounds} from '../src/core/sheetGesture';
import {wheelDistance,wheelStep,wheelStop} from '../src/core/sheetWheel';

test('wheel input supports trackpad fractions, lines and pages without taking horizontal scroll',()=>{
  assert.equal(wheelDistance(.2,-.8,0,500),-.8);
  assert.equal(wheelDistance(0,3,1,500),48);
  assert.equal(wheelDistance(0,-1,2,500),-500);
  assert.equal(wheelDistance(0,990,0,500),500);
  assert.equal(wheelDistance(-18,10,0,500),0);
  assert.equal(wheelDistance(0,Number.NaN,0,500),0);
  assert.equal(wheelDistance(Infinity,3,1,500),0);
});

test('a short stroke advances one position, a long swipe can cross two',()=>{
  const bounds=sheetBounds(110,380,745);
  assert.equal(wheelStep(1,1.3),1);
  assert.equal(wheelStep(1,Number.NaN),1);
  assert.equal(wheelStep(2,-100),2);
  assert.equal(wheelStep(0,100),0);
  assert.equal(wheelStop(0,110,125,bounds),1);
  assert.equal(wheelStop(1,380,440,bounds),2);
  assert.equal(wheelStop(2,745,710,bounds),1);
  assert.equal(wheelStop(1,380,361,bounds),0);
  assert.equal(wheelStop(1,380,376,bounds),1);
  assert.equal(wheelStop(0,110,740,bounds),2);
  assert.equal(wheelStop(2,745,146,bounds),0);
});

test('short landscape uses just the two real positions',()=>{
  const short=sheetBounds(140,310,310);
  assert.equal(wheelStop(0,140,151,short),2);
  assert.equal(wheelStop(2,310,221,short),0);
});

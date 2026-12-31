// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {dragSheet,sheetBounds,sheetDecision,sheetPull,sheetSnap,stopHeight} from '../src/core/sheetGesture';

test('a panel accepts deliberate vertical pulls and ignores taps or sideways gestures',()=>{
  assert.equal(sheetDecision(1,-26),true);
  assert.equal(sheetDecision(1,26),false);
  assert.equal(sheetDecision(1,-11,-400),true);
  assert.equal(sheetDecision(1,11,400),false);
  assert.equal(sheetDecision(1,11,-400),null);
  assert.equal(sheetDecision(0,8,900),null);
  assert.equal(sheetDecision(40,38,800),null);
  assert.equal(sheetDecision(3,18),null);
});
test('sheet feedback is symmetric, continuous and bounded even on very long pulls',()=>{
  assert.equal(sheetPull(0),0);
  for(const d of [1,8,20,50,100,500,5000]){
    assert.ok(sheetPull(d)>sheetPull(d-1));
    assert.ok(sheetPull(d)<16);
    assert.equal(sheetPull(d),-sheetPull(-d));
  }
});

test('Explore follows each movement including reversals and never moves past safe bounds',()=>{
  const sizes=sheetBounds(143,390,780);
  let h=143;
  for(const [delta,expected] of [[-59,202],[-310,512],[70,442],[-802,780],[3,777],[805,143],[-20,163]]){
    h=dragSheet(h,delta,sizes);
    assert.equal(h,expected);
  }
  assert.equal(stopHeight(0,sizes),143);
  assert.equal(stopHeight(1,sizes),390);
  assert.equal(stopHeight(2,sizes),780);
});
test('sheet release chooses compact, middle and full using both height and velocity',()=>{
  const b=sheetBounds(142,435,728);
  assert.equal(sheetSnap(166,-50,0,b),0);
  assert.equal(sheetSnap(245,-500,0,b),1);
  assert.equal(sheetSnap(620,20,1,b),2);
  assert.equal(sheetSnap(420,-1600,0,b),2);
  assert.equal(sheetSnap(450,1360,2,b),0);
  assert.equal(sheetSnap(430,0,2,b),1);
  assert.equal(sheetSnap(400,2000,1,b),0);
  assert.equal(sheetSnap(700,0,2,b),2);
  const two=sheetBounds(151,303,310);
  assert.equal(sheetSnap(287,0,0,two),2);
  assert.equal(sheetSnap(159,0,2,two),0);
  const tiny=sheetBounds(205,241,139);
  assert.equal(sheetSnap(140,90,1,tiny),1);
  assert.equal(dragSheet(220,0,tiny),139);
});

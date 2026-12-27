// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {sheetDecision,sheetPull} from '../src/core/sheetGesture';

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

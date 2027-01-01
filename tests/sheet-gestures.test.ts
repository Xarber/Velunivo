// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {dragSheet,scrollSheetBy,sheetBodyOffsets,sheetBounds,sheetCanStart,sheetCommand,sheetDecision,sheetEdgeProgress,sheetHeaderHeight,sheetPull,sheetReleaseSpeed,sheetSnap,sheetTravelOffset,stopHeight} from '../src/core/sheetGesture';

test('switching a folded recorder to a taller summary keeps Finish reachable before any drag',()=>{
  const header=sheetHeaderHeight(72,55);
  const preview=sheetBounds(header+68,227,227);
  assert.equal(preview.compact,123);
  // On Android the new 129 dp footer exceeds the previous compact stop.
  const readback=Math.max(0,preview.compact-129);
  const next=sheetHeaderHeight(header,readback);
  const recording=sheetBounds(next+129,276,276);
  assert.equal(stopHeight(0,recording)-129,55);
  assert.equal(sheetHeaderHeight(next,Number.NaN),55);
  assert.equal(sheetHeaderHeight(next,-1),55);
  assert.equal(sheetHeaderHeight(next,21),21);
  assert.equal(sheetHeaderHeight(next,84.5),84.5);
});

test('a permission prompt cannot leave the resting navigation sheet over the next turn',()=>{
  // 568 × 320 dp, 32 above the column, 12 below, 55 header and 113 footer.
  for(const height of [228,276,228,276]){
    const rest=height-168;
    assert.equal(sheetTravelOffset(height,rest,-1),0);
    assert.deepEqual(sheetBodyOffsets(rest,height-168),{shift:height-168,spill:0});
  }
  assert.ok(32+sheetBodyOffsets(108,108).shift>32+86);
});

test('drag, snap and reverse preserve the gap for a pinned ride and a planner with a sliding row',()=>{
  const full=470,compact=144;
  for(const start of [compact,303,full]){
    const rest=full-start;
    for(const live of [start,229,full,319,compact,start]){
      for(const pin of [0,78]){
        const threshold=full-compact-pin;
        const offset=sheetTravelOffset(full,rest,live);
        const {shift,spill}=sheetBodyOffsets(rest+offset,threshold);
        assert.equal(shift+spill,full-live);
        assert.equal(spill,Math.max(0,compact+pin-live));
        assert.ok(shift<=threshold);
      }
    }
  }
});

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

test('grip and list agree on when a drag belongs to the panel',()=>{
  assert.equal(sheetCanStart(1,5),'wait');
  assert.equal(sheetCanStart(1,-8),'drag');
  assert.equal(sheetCanStart(8,-8),'scroll');
  assert.equal(sheetCanStart(13,9),'scroll');
  assert.equal(sheetCanStart(1,10),'drag');
});

test('one continuous scroll expands first, reverses in the list and lowers only past its top',()=>{
  const b=sheetBounds(148,362,545);
  let state={height:b.middle,offset:0};
  for(const [dy,height,offset] of [
    [-120,482,0],[-100,545,37],[-20.5,545,57.5],[21,545,36.5],[62,519.5,0],
    [-25.5,545,0],[397,148,0],[100,148,0],[-.25,148.25,0],[-420,545,23.25],
  ]){
    state=scrollSheetBy(state.height,state.offset,dy,b);
    assert.deepEqual(state,{height,offset});
  }
});

test('the split is independent of sample size, bounces and intermediate stops',()=>{
  for(const bounds of [sheetBounds(124,330,724),sheetBounds(124,330,348),sheetBounds(200,184,184)]){
    for(const step of [.5,7,84,301]){
      let state={height:bounds.compact,offset:-2};
      const count=Math.ceil(760/step);
      for(let i=0;i<count;i++)state=scrollSheetBy(state.height,state.offset,-step,bounds);
      assert.deepEqual(state,{height:bounds.full,offset:count*step-(bounds.full-bounds.compact)});
      assert.deepEqual(scrollSheetBy(state.height,state.offset,count*step,bounds),{height:bounds.compact,offset:0});
    }
  }
});

test('a restored offset is never discarded when the keyboard changes panel height',()=>{
  const b=sheetBounds(100,300,450);
  assert.deepEqual(scrollSheetBy(300,24,-10,b),{height:310,offset:24});
  assert.deepEqual(scrollSheetBy(300,24,12,b),{height:300,offset:12});
  assert.deepEqual(scrollSheetBy(300,24,27,b),{height:297,offset:0});
});

test('flicks can reach the next position without crossing a tall phone and holds lose momentum',()=>{
  const b=sheetBounds(145,500,980);
  assert.equal(sheetSnap(163,-700,0,b),1);
  assert.equal(sheetSnap(958,700,2,b),1);
  assert.equal(sheetSnap(510,-740,1,b),2);
  assert.equal(sheetSnap(490,740,1,b),0);
  assert.equal(sheetSnap(163,sheetReleaseSpeed(-2000,110),0,b),0);
  assert.equal(sheetSnap(162,NaN,0,b),0);
  assert.equal(sheetReleaseSpeed(Infinity,0),0);
  assert.equal(sheetReleaseSpeed(-2900,10),-2200);
  assert.equal(sheetReleaseSpeed(2400,90),2200);
  assert.equal(sheetReleaseSpeed(-714,25),-714);
});

test('edge expansion is continuous, starts above the middle and can be reversed on short screens',()=>{
  for(const b of [sheetBounds(143,389,733),sheetBounds(158,225,249)]){
    const start=b.middle<b.full?b.middle:b.compact;
    assert.equal(sheetEdgeProgress(start,b),0);
    assert.equal(sheetEdgeProgress(b.full,b),1);
    for(let i=start;i<b.full;i++){
      const step=sheetEdgeProgress(i+1,b)-sheetEdgeProgress(i,b);
      assert.ok(step>=0 && step<.03);
    }
  }
  assert.equal(sheetCommand(1,2,true),0);
  assert.equal(sheetCommand(1,0,true),2);
  assert.equal(sheetCommand(1,2,false),1);
  assert.equal(sheetCommand(0,2,true),0);
  assert.equal(sheetCommand(2,0,false),2);
});

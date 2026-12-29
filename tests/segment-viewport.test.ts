// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moreSegments,revealSegment,segmentOverflow} from '../src/core/segmentViewport';

const overview={x:4,width:84},performance={x:88,width:106},power={x:194,width:88};
const battery={x:282,width:197},last={x:479,width:98};
const items=[overview,performance,power,battery,last];

test('the paging action is absent until the whole track overflows, including after a resize',()=>{
  assert.equal(segmentOverflow(0,581),false);
  assert.equal(segmentOverflow(344,344.5),false);
  assert.equal(segmentOverflow(344,581),true);
  assert.equal(segmentOverflow(650,581),false);
});
test('scrolling to the first incomplete option also works with a long localized label',()=>{
  assert.equal(moreSegments(581,{x:0,width:252},items),190);
  assert.equal(moreSegments(581,{x:190,width:252},items),278);
  assert.equal(moreSegments(581,{x:278,width:252},items),329);
  assert.equal(moreSegments(581,{x:328.7,width:252},items),0);
  assert.equal(moreSegments(581,{x:0,width:0},items),0);
  assert.equal(moreSegments(581,{x:0,width:252},[last,battery,power,overview]),190);
});
test('a selection scrolls only far enough to reveal its label',()=>{
  const view={x:50,width:300};
  assert.equal(revealSegment(undefined,view),undefined);
  assert.equal(revealSegment(power,view),undefined);
  assert.equal(revealSegment(overview,view),0);
  assert.equal(revealSegment(last,view),281);
  assert.equal(revealSegment(power,{x:300,width:0}),undefined);
  assert.equal(revealSegment(battery,{x:200,width:136}),278);
});

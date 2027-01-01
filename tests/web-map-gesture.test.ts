// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {webMapGesture} from '../src/services/webMapGesture';

test('resuming follow wins over the previous drag, including its remaining frames', () => {
  for (const [move, release] of [
    ['mousemove', 'mouseup'], ['touchmove', 'touchend'], ['pointermove', 'pointerup'],
    ['pointermove', 'pointercancel'], ['touchmove', 'touchcancel'],
  ]) {
    let following = true;
    const pan = webMapGesture(() => { following = false; });
    const originalEvent = {type: move};
    pan({type: 'movestart', originalEvent});
    assert.equal(following, false);
    following = true;
    pan({type: 'move', originalEvent});
    pan({type: 'move', originalEvent: {type: release}});
    assert.equal(following, true, release);
    pan({type: 'move', originalEvent: {type: move}});
    assert.equal(following, false, 'a new gesture must still suspend tracking');
  }
});

test('programmatic moves and rotations leave tracking alone, deliberate zoom and key input count once', () => {
  let count = 0;
  const pan = webMapGesture(() => count++);
  pan({type: 'movestart'});
  pan({type: 'move', originalEvent: {type: 'resize'}});
  pan({type: 'move', originalEvent: {type: 'orientationchange'}});
  assert.equal(count, 0);
  for (const type of ['touchend', 'mouseup', 'wheel', 'keydown', 'dblclick']) {
    const originalEvent = {type};
    pan({type: 'movestart', originalEvent});
    pan({type: 'move', originalEvent});
    pan({type: 'move', originalEvent});
  }
  assert.equal(count, 5);
});

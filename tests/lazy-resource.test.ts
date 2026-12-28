// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {lazyResource} from '../src/core/lazyResource';
import {technicalNotes} from '../src/core/technicalNotes';

test('a group of map previews loads one module, including a listener leaving during the request', async () => {
  let calls = 0;
  const source = lazyResource(async () => {
    calls++;
    return 'map';
  });
  const events: string[] = [];
  const stop = source.subscribe(() => events.push(source.snapshot().status));
  assert.equal(source.snapshot().status, 'idle');
  const task = source.start();
  assert.equal(source.start(), task);
  stop();
  await task;
  assert.deepEqual(events, ['loading']);
  const ready = source.snapshot();
  assert.deepEqual(ready, {status: 'ready', value: 'map'});
  await source.start();
  assert.equal(source.snapshot(), ready);
  assert.equal(calls, 1);
});

test('one failed load allows a later user retry without an automatic retry loop', async () => {
  let available = false;
  const source = lazyResource(async () => {
    if (!available) throw Error('offline');
    return 2;
  });
  const states: string[] = [];
  source.subscribe(() => states.push(source.snapshot().status));
  await source.start();
  assert.equal(source.snapshot().status, 'error');
  available = true;
  await source.start();
  assert.deepEqual(states, ['loading', 'error', 'loading', 'ready']);
  assert.deepEqual(source.snapshot(), {status: 'ready', value: 2});
});

test('only recorded versions return technical notes, even for an inherited property name', () => {
  assert.match(technicalNotes('0.1.0')[0].sha, /^[a-f0-9]{40}$/);
  assert.deepEqual(technicalNotes('unknown'), []);
  assert.deepEqual(technicalNotes('constructor'), []);
});

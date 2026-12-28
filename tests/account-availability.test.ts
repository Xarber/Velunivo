// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {accountAvailability} from '../src/core/accountAvailability';

type Callbacks = Parameters<typeof accountAvailability>[0];

function checkFixture(overrides:Partial<Callbacks> = {}) {
  const events:string[] = [];
  const session = accountAvailability({
    available: () => true,
    async pickup() { events.push('keychain'); return 'idle'; },
    async read() { events.push('server'); return {signedIn:false,enabled:true}; },
    onHandoff: result => events.push(result),
    onStatus: status => events.push(status.signedIn ? 'signed-in' : 'guest'),
    onFailure: () => events.push('unavailable'),
    ...overrides,
  });
  return {events,session};
}

test('a failed Keychain read becomes actionable, stays idle and retries explicitly',async()=>{
  let failed=true;
  const {events,session} = checkFixture({
    async pickup() {
      if (failed) throw new Error('test failure -34018');
      return 'idle';
    }
  });
  await session.check();
  for(let i=0;i<30;i++)await session.check(true);
  assert.deepEqual(events,['unavailable']);
  failed=false;
  await session.check();
  await session.check(true);
  assert.deepEqual(events,['unavailable','idle','server','guest']);
});

test('one screen has one active check and no idle polling, including time in the background',async()=>{
  let foreground=false;
  const {events,session}=checkFixture({available:()=>foreground});
  await session.check();
  foreground=true;
  await session.check(true);
  assert.deepEqual(events,[]);
  await Promise.all([session.check(),session.check(),session.check(true)]);
  for(let i=0;i<10;i++)await session.check(true);
  assert.deepEqual(events,['keychain','idle','server','guest']);
});

test('an active browser handoff survives transient failure and stops polling after connection',async()=>{
  let attempt=0;
  const {events,session}=checkFixture({
    async pickup(){
      if(++attempt===1) return 'pending';
      if(attempt===2) throw Error('offline');
      return 'connected';
    },
    async read(){return {signedIn:true,enabled:true};}
  });
  session.setPending(true);
  for(let i=0;i<4;i++)await session.check(true);
  assert.deepEqual(events,['pending','unavailable','connected','signed-in']);
});

test('restore, cancellation and expiration only check the server when appropriate',async()=>{
  let pending=true;
  const {session,events}=checkFixture({async pickup(){return pending?'pending':'expired';}});
  await session.check();
  session.setPending(false);
  await session.check(true);
  session.setPending(true);
  pending=false;
  await session.check(true);
  await session.check(true);
  assert.deepEqual(events,['pending','server','guest','expired','server','guest']);
});

test('screen blur drops the result, failure and subsequent requests',async()=>{
  const early=checkFixture();
  const a=early.session.check();
  early.session.dispose();
  await a;
  await early.session.check();
  assert.deepEqual(early.events,['keychain']);
  for(const fails of [false,true]){
    const late=checkFixture({async read(){
      if(fails) throw Error('server error');
      return {enabled:true,signedIn:true};
    }});
    const b=late.session.check();
    await Promise.resolve();
    late.session.dispose();
    await b;
    assert.deepEqual(late.events,['keychain','idle']);
  }
});

test('malformed or unavailable responses never imply a successful sign-out',async()=>{
  for (const reply of [null, {}, {enabled:true}, {enabled:true,signedIn:'false'},new Error('timeout')]){
    const {events,session}=checkFixture({async read(){
      if(reply instanceof Error) throw reply;
      return reply as never;
    }});
    await session.check();
    assert.deepEqual(events,['keychain','idle','unavailable']);
  }
});

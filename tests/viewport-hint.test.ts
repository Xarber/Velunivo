// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {viewportHint} from '../src/core/viewportHint';

test('a late launch read cannot replace the first real position and subscribers share storage',async()=>{
  let finish!:(s:string)=>void, reads=0, events=0;
  const writes:string[]=[];
  const hint=viewportHint(()=>{reads++;return new Promise(done=>{finish=done;});},async json=>{writes.push(json);});
  const stop=hint.subscribe(()=>events++);
  const leave=hint.subscribe(()=>events++);
  assert.equal(reads,1);
  assert.equal(hint.snapshot().ready,false);
  hint.remember([12,42],0);
  finish('[9,45]');
  await Promise.resolve();
  assert.deepEqual(hint.snapshot(),{ready:true,coordinate:[12,42]});
  assert.equal(events,2);
  hint.remember([13,42],5000);
  hint.remember([12,42],20000);
  hint.remember([200,90],21000);
  stop();
  hint.remember([13,43],25000);
  assert.deepEqual(writes,['[12,42]','[13,43]']);
  assert.equal(events,3);
  leave();
});
test('cold starts recover good hints and stay usable with invalid or unavailable storage',async()=>{
  for (const raw of ['[12,42]','[99,99]','{"bad"',null,undefined]) {
    const hint=viewportHint(async()=>{if(raw===undefined)throw new Error('No storage');return raw;},async()=>{throw new Error('Disk full');});
    const stop=hint.subscribe(()=>{});
    await Promise.resolve();
    assert.equal(hint.snapshot().ready,true);
    assert.deepEqual(hint.snapshot().coordinate,raw==='[12,42]'?[12,42]:undefined);
    hint.remember([8,45]);
    assert.deepEqual(hint.snapshot().coordinate,[8,45]);
    stop();
  }
});

test('a confirmed reset clears both pending GPS writes and stale startup state',async()=>{
  let original!: (value:string)=>void,save!:()=>void;
  let stored:string|null=null;
  const hint=viewportHint(()=>new Promise(resolve=>{original=resolve;}),json=>new Promise<void>(resolve=>{
    save=()=>{stored=json;resolve();};
  }));
  const stop=hint.subscribe(()=>{});
  hint.remember([12,42],0);
  const clearing=hint.clear(async()=>{stored=null;});
  hint.remember([13,42],20000);
  save();
  await clearing;
  original('[7,40]');await Promise.resolve();
  assert.equal(stored,null);
  assert.deepEqual(hint.snapshot(),{ready:true});
  hint.remember([14,42],21000);
  save();
  assert.equal(stored,'[14,42]');
  stop();
});

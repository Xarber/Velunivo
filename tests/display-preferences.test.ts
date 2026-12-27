// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {displayPreference} from '../src/core/displayPreference';
import {markerOpacity,nextMarkerFade} from '../src/core/mapFreshness';

test('a screen shares one native observer and late preference reads never override a live change',async()=>{
  let reads=0, listeners=0, changes=0;
  let update!:(v:boolean)=>void, finish!:(v:boolean)=>void;
  const preference=displayPreference(
    ()=>{reads++;return new Promise(done=>{finish=done;});},
    callback=>{update=callback;listeners++;return ()=>{listeners--;};}
  );
  const leave=Array.from({length:100},()=>preference.subscribe(()=>{changes++;}));
  assert.equal(reads,1);
  assert.equal(listeners,1);
  update(true);
  finish(false);
  await Promise.resolve();
  assert.equal(preference.snapshot(),true);
  assert.equal(changes,0);
  update(false);
  assert.equal(changes,100);
  leave[0]();
  update(true);
  assert.equal(changes,199);
  leave.forEach(remove=>remove());
  assert.equal(listeners,0);
  const a=preference.subscribe(()=>{});
  const first=finish;
  a();
  const b=preference.subscribe(()=>{});
  first(false);
  await Promise.resolve();
  assert.equal(preference.snapshot(),true);
  finish(false);
  await Promise.resolve();
  assert.equal(preference.snapshot(),false);
  b();
});
test('failed platform reads keep the accessible default',async()=>{
  const pref=displayPreference(()=>Promise.reject(new Error('unavailable')),()=>()=>{});
  const stop=pref.subscribe(()=>assert.fail('unnecessary change'));
  await Promise.resolve();
  assert.equal(pref.snapshot(),true);
  stop();
});
test('markers update only when the older of GPS and presence crosses a freshness boundary',()=>{
  assert.equal(nextMarkerFade(undefined,undefined),null);
  for(const [fix,heartbeat] of [[1000,1500],[1200,1000],[1000,undefined],[undefined,1000]]) {
    assert.equal(nextMarkerFade(fix,heartbeat,2000),19001);
    assert.equal(nextMarkerFade(fix,heartbeat,21000),1);
    assert.equal(markerOpacity(fix,heartbeat,21000),1);
    assert.equal(markerOpacity(fix,heartbeat,21001),.7);
    assert.equal(nextMarkerFade(fix,heartbeat,21001),40000);
    assert.equal(markerOpacity(fix,heartbeat,61001),.45);
    assert.equal(nextMarkerFade(fix,heartbeat,61001),null);
  }
  assert.equal(nextMarkerFade(NaN,1000,2000),null);
  assert.equal(markerOpacity(NaN,1000,2000),.45);
});

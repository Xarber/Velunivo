// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {libraryBattery,memoryTrack,observeCollection,previewCardWidth,previewGap} from '../src/core/libraryPreview';
import {sampleMemories} from '../src/core/sampleData';
import type {RecordedRide} from '../src/core/recordings';

test('preview cards fit narrow phones, use measured safe area and cap tablet width',()=>{
  assert.equal(previewCardWidth(0,4,1),0);
  assert.equal(previewCardWidth(NaN,4,1),0);
  assert.equal(previewCardWidth(380,0,1),0);
  assert.equal(previewCardWidth(278,1,1),278);
  assert.equal(previewCardWidth(1120,1,1),348);
  for(const w of [188,280,343,523,600,812,920,1040]){
    for(const c of [2,3,4,57]){
      const normal=previewCardWidth(w,c,1);
      const large=previewCardWidth(w,c,1.8);
      assert.ok(normal<=w && large<=w);
      assert.ok(normal<=348 && large<=348);
      assert.ok(normal>=Math.min(w,217));
      assert.ok(large>=Math.min(w,315));
    }
  }
  assert.equal(previewCardWidth(1040,4,1)*4+previewGap*3,1040);
  assert.equal(previewCardWidth(1040,99,1),previewCardWidth(1040,4,1));
});

test('sample memories never borrow a private route even for overlapping dates',()=>{
  const sample=sampleMemories[0];
  const ride={startedAt:sample.startedAt,lastFixAt:sample.endedAt,preview:[[1,2],[3,4]]} as RecordedRide;
  assert.equal(memoryTrack(sample,[ride]),sample.preview);
  assert.equal(memoryTrack({...sample,id:'real'},[ride]),ride.preview);
  assert.equal(memoryTrack({...sample,id:'real'},[]),sample.preview);
  assert.deepEqual(memoryTrack({...sample,id:'sample-1',preview:undefined},[ride]),[]);
  assert.deepEqual(memoryTrack({...sample,id:'real',preview:undefined},[{...ride,startedAt:sample.endedAt!+1}]),[]);
});

test('refresh bursts coalesce and outdated, failed or blurred reads cannot erase newer data',async()=>{
  const reads:PromiseWithResolvers<number[]>[]=[];
  let invalidated=()=>{},stopped=false,failures=0;
  const results:number[][]=[];
  const cancel=observeCollection(()=>{
    const request=Promise.withResolvers<number[]>();
    reads.push(request);
    return request.promise;
  },notify=>{invalidated=notify;return ()=>{stopped=true;};},rows=>results.push(rows),()=>failures++);
  for(let i=0;i<200;i++)invalidated();
  assert.equal(reads.length,1);
  reads[0].resolve([1]);await setImmediate();
  assert.equal(reads.length,2);
  assert.deepEqual(results,[]);
  reads[1].resolve([2]);await setImmediate();
  assert.deepEqual(results,[[2]]);
  invalidated();invalidated();reads[2].reject(new Error('outdated'));await setImmediate();
  assert.equal(failures,0);
  reads[3].reject(new Error('offline'));await setImmediate();
  assert.equal(failures,1);
  invalidated();cancel();invalidated();
  reads[4].resolve([5]);await setImmediate();
  assert.deepEqual(results,[[2]]);
  assert.equal(reads.length,5);
  assert.equal(stopped,true);
});

test('library and full history agree on legacy, skipped, hidden and zero battery reports',()=>{
  const manual={batteryUsagePercent:12,batteryUsageSource:'manual' as const};
  const sensor={...manual,batteryUsageSource:'bluetooth' as const};
  assert.equal(libraryBattery(manual,false),12);
  assert.equal(libraryBattery({...manual,batteryUsagePercent:0},false),0);
  assert.equal(libraryBattery({batteryUsagePercent:100,batteryFeedback:'answered'},true),100);
  assert.equal(libraryBattery(sensor,true),12);
  assert.equal(libraryBattery(sensor,false),undefined);
  assert.equal(libraryBattery({...sensor,bluetooth:{simulated:true} as RecordedRide['bluetooth']},true),undefined);
  for (const batteryUsagePercent of [undefined,NaN,Infinity,-1,101])
    assert.equal(libraryBattery({...manual,batteryUsagePercent},true),undefined);
  for(const batteryFeedback of ['pending','skipped'] as const)
    assert.equal(libraryBattery({...manual,batteryFeedback},true),undefined);
  assert.equal(libraryBattery({batteryUsagePercent:20},true),undefined);
});

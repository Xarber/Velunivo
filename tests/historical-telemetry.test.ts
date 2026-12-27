// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trendPoint,createTrendReader} from '../src/core/historicalTelemetry';
import type {AdvancedAnalytics} from '../src/core/advancedTelemetry';
import type {RecordedRide} from '../src/core/recordings';

const rides=Array.from({length:50},(_,i)=>({id:String(i),startedAt:1000-i,preview:[]}) as unknown as RecordedRide);
const report={benchmarks:{},sustained:[],sag:[],quality:{score:78,interruptions:2},electrical:{coveredSeconds:0,netWh:0}} as unknown as AdvancedAnalytics;

test('time series keeps missing observations distinct from true zero readings',()=>{
  const empty=trendPoint(rides[0],report);
  assert.equal(empty.netWh,undefined);
  assert.equal(empty.voltageSag,undefined);
  assert.equal(empty.sustainedSpeed,undefined);
  assert.equal(empty.accelerationBenchmark,undefined);
  assert.equal(empty.quality,78);
  const a=trendPoint({...rides[0],start:[1,2]},{
    ...report,electrical:{...report.electrical,coveredSeconds:12},
    sag:[2.4,1.6].map((drop,at)=>({at,drop,lowVoltage:35,acceleration:1,confidence:'high'})),
    sustained:[20,24].map((speedKmh,at)=>({at,seconds:10,speedKmh})),
    benchmarks:{'20':[{at:0,seconds:4},{at:1,seconds:3.5}]},
  });
  assert.equal(a.netWh,0);
  assert.equal(a.voltageSag,2.4);
  assert.equal(a.sustainedSpeed,24);
  assert.equal(a.accelerationBenchmark,3.5);
  assert.deepEqual(a.coordinate,[1,2]);
});
test('extending the visible history only analyzes newly visible or replaced rides',async()=>{
  let reads=0;
  const read=createTrendReader(async()=>{reads++;return report;});
  const visible=(count:number)=>read(rides,count,()=>{},()=>false);
  assert.equal((await visible(25))?.length,25);
  assert.equal(reads,25);
  const progress:number[]=[];
  const longer=await read(rides,50,p=>progress.push(p),()=>false);
  assert.equal(longer?.length,50);
  assert.equal(longer?.[0].at,951);
  assert.equal(reads,50);
  assert.deepEqual([progress[0],progress.at(-1)],[1/25,1]);
  await visible(25);
  assert.equal(reads,50);
  await read([{...rides[0]},...rides.slice(1)],50,()=>{},()=>false);
  assert.equal(reads,51);
});
test('leaving the screen cancels work and cannot republish unfinished history',async()=>{
  let reads=0;
  const read=createTrendReader(async()=>{reads++;return report;});
  const warn=()=>assert.fail('stale result');
  assert.equal(await read(rides,25,warn,()=>true),undefined);
  assert.equal(reads,0);
  assert.equal(await read(rides,25,warn,()=>reads>0),undefined);
  assert.equal(reads,1);
});

// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeTelemetry} from '../src/core/advancedTelemetry';
import {createAnalysisReader} from '../src/core/analysisReader';
import {comparisonOf, matchedRides, recentCandidates, similarRoute} from '../src/core/rideComparison';
import {normalizedComparisons, telemetryInsights} from '../src/core/telemetryInsights';
import type {RecordedRide} from '../src/core/recordings';

const ride: RecordedRide = {
  id: 'one', name: 'Test', startLabel: 'A', endLabel: 'B', startedAt: 1000, endedAt: 601000,
  vehicle: {id: 'v', name: 'Scooter', kind: 'escooter', maxSpeed: 30, ridingLimit: 25, totalMassKg: 80},
  samples: 0, chunks: 0, meters: 2000, preview: [], status: 'finished',
};
const base = analyzeTelemetry(ride, []);
const analytics = {
  ...base, averageMovingKmh: 16, whPerKm: 24, batteryDrop: 10, temperatureChange: 15,
  quality: {...base.quality, gps: 93, electrical: 84, battery: 95},
  series: [0,1,2,3,4].map(i=>({at:i,coordinate:[9,45] as [number,number],temperature:15+i,battery:80-i})),
  benchmarks: {'20': [4,8,7].map(seconds=>({seconds,at:0}))},
  sag: [1,3,2,50].map((drop,i)=>({drop, at:i,lowVoltage:34,acceleration:1,confidence:i===3?'moderate' as const:'high' as const})),
};
const reference = {ride, analytics};
const other = {...ride, id: 'other'};
const rides = Array.from({length: 12}, (_,index)=>({...ride,id:'ride-'+index}));

test('comparison numbers preserve measured medians and confidence without retaining points',()=>{
  const result = comparisonOf(analytics);
  assert.equal(comparisonOf(result), result);
  assert.equal(result.medianTemperature,17);
  assert.equal(result.medianBattery,78);
  assert.equal(result.typicalSag,2);
  assert.equal(result.typicalStart,7);
  assert.equal(result.temperatureCovered,true);
  for(const key of ['series','sag','benchmarks','sustained','coordinate','speedBands']) assert.ok(!(key in result));
  const unknown=comparisonOf(base);
  assert.equal(unknown.typicalSag,undefined);
  assert.equal(unknown.typicalStart,undefined);
  assert.equal(unknown.medianBattery,undefined);
  assert.equal(unknown.temperatureCovered,false);
});

test('full and compact reference rides give identical baselines and observations',()=>{
  const peers=rides.map((r,i)=>({ride:r,analytics:{...analytics,temperatureChange:4,whPerKm:9+i/5,rideId:r.id}}));
  const compact=peers.map(p=>({ride:p.ride,analytics:comparisonOf(p.analytics)}));
  assert.deepEqual(normalizedComparisons(reference,peers),normalizedComparisons(reference,compact));
  assert.deepEqual(telemetryInsights(reference,peers),telemetryInsights(reference,compact));
  const findings = telemetryInsights(reference,compact);
  assert.ok(findings.some(row=>row.id==='heat'));
  assert.ok(findings.some(row=>row.id==='efficiency'));
  assert.equal(matchedRides(reference,[{ride:other,analytics:{...compact[0].analytics,medianBattery:55}}]).length,0);
  assert.equal(matchedRides(reference,[{ride:other,analytics:{...compact[0].analytics,medianTemperature:35}}]).length,0);
  assert.equal(matchedRides(reference,[{ride:other,analytics:{...compact[0].analytics,averageMovingKmh:25}}]).length,0);
  assert.equal(matchedRides({ride,analytics:base},compact).length,0);
});

test('skip impossible comparisons without searching older rides for replacements',()=>{
  const candidates = [...rides];
  candidates[1]={...other,meters:4000};
  assert.deepEqual(recentCandidates(ride,analytics,candidates),rides.slice(0,10).filter((_,i)=>i!==1));
  assert.deepEqual(recentCandidates(ride,base,rides),[]);
  assert.deepEqual(recentCandidates(ride,analytics,rides.slice(0,2)),[]);
  assert.equal(recentCandidates(ride,analytics,rides.slice(0,3)).length,3);
  assert.deepEqual(recentCandidates(ride,{...analytics,whPerKm:undefined},rides.slice(0,4)),[]);
  assert.equal(recentCandidates(ride,{...analytics,whPerKm:undefined},rides.slice(0,5)).length,5);
  for(const peer of [ride,{...other,meters:0},{...other,vehicle:{...ride.vehicle,totalMassKg:120}},
    {...other,vehicle:{...ride.vehicle,ridingLimit:12}},{...other,vehicle:{...ride.vehicle,id:'x'}}]){
    assert.equal(similarRoute(ride,peer),false);
  }
  assert.equal(similarRoute(ride,{...other,meters:3000}),true);
});

test('reuse a sensor report and compact peer values, never a full history of point series',async()=>{
  let reads=0, epoch=0;
  const reader=createAnalysisReader(async(r,_ranges,_starts,sensors)=>{
    reads++;
    return {analytics:{...analytics,rideId:r.id},sensors};
  },()=>epoch);
  const a=reader.read(ride,'x',undefined,true);
  const [detail,peer]=await Promise.all([a,reader.compare(ride,'x')]);
  assert.equal(reads,1);
  assert.equal(detail.sensors,true);
  assert.equal(peer.rideId,ride.id);
  for(const r of rides) await reader.compare(r);
  for(const r of rides) await reader.compare(r);
  assert.equal(await reader.read(ride,'x'),detail);
  assert.equal(reads,13);
  assert.equal((await reader.read(rides[0])).sensors,false);
  assert.equal(reads,14);
  epoch++;
  await reader.compare(ride,'x');
  await reader.compare(ride,'x','10');
  await reader.compare({...ride},'x','10');
  assert.equal(reads,17);
});

test('recover from read failures and discard superseded and in-progress computations',async()=>{
  let calls=0,epoch=0;
  const reader=createAnalysisReader(async(_ride,_ranges,_starts,sensors)=>{
    if(++calls===1) throw new Error('Temporary');
    return {analytics,sensors};
  },()=>epoch);
  await assert.rejects(reader.compare(ride),/Temporary/);
  const partial=reader.read(ride);
  const complete=reader.read(ride,undefined,undefined,true);
  await Promise.all([partial,complete]);
  assert.equal((await reader.read(ride)).sensors,true);
  assert.equal(calls,3);
  const live={...ride,status:'recording' as const};
  await Promise.all([reader.compare(live),reader.compare(live)]);
  assert.equal(calls,5);
  const stale=reader.compare(other);
  epoch++;
  await stale;
  await reader.compare(other);
  assert.equal(calls,7);
});

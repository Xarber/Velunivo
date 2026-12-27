// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {telemetryPlot,plotHeight,plotInset,type ChartPoint} from '../src/core/telemetryPlot';
import {hasRideInsights,rideInsights} from '../src/core/rideInsights';
import {rideStatistics} from '../src/core/rideStatistics';
import type {RecordedRide} from '../src/core/recordings';
import {createVehicle} from '../src/core/vehicles';

const point=(at:number,power?:number):ChartPoint=>({at,coordinate:[0,0],power});
test('unknowns and loss of signal interrupt the stroke, never become measured zeroes',()=>{
  const points=[point(0),point(1,0),point(2,2),point(3),point(4,4),point(25000,5),point(25002,NaN)];
  const p=telemetryPlot(points,'power',300,2)!;
  assert.deepEqual(p.valid,[1,2,4,5]);
  assert.equal(p.min,0);
  assert.equal(p.max,10);
  assert.equal(p.path.match(/M/g)?.length,3);
  assert.equal(p.cursor(1)?.value,0);
  assert.equal(p.cursor(3)?.value,undefined);
  assert.equal(p.cursor(3)?.y,undefined);
  assert.equal(p.cursor(4)?.value,8);
  assert.equal(p.cursor(null),null);
  assert.equal(p.cursor(50),null);
  assert.equal(p.pick(-10),1);
  assert.equal(p.pick(302),5);
});
test('out-of-order and coincident timestamps preserve source indices and valid SVG',()=>{
  const points=[point(50,5),point(25,1),point(25,3),point(0,2),point(NaN,50)];
  const p=telemetryPlot(points,'power',120)!;
  assert.deepEqual(p.valid,[3,1,2,0]);
  assert.equal(p.cursor(2)?.position,2);
  assert.equal(p.cursor(4),null);
  assert.equal(p.pick(60),1);
  assert.equal(p.pick(73),2);
  assert.doesNotMatch(p.path,/NaN|Infinity/);
  const flat=telemetryPlot([point(1,-5),point(1,-5)],'power',80)!;
  assert.equal(flat.cursor(0)?.y,plotHeight/2);
  assert.equal(flat.cursor(0)?.x,40);
  assert.equal(flat.cursor(1)?.position,1);
});
test('extrema and precise time picking survive a 150,000-point source',()=>{
  const points=Array.from({length:150000},(_,i)=>point(i,20));
  points[246].power=-2;
  points[245].power=102;
  points[2510].power=-1;
  points[2511].power=90;
  const p=telemetryPlot(points,'power',280)!;
  assert.ok(p.path.length<20000);
  assert.match(p.path,/,127\.0/);
  assert.match(p.path,/,7\.0/);
  assert.equal(p.cursor(245)?.y,plotInset);
  assert.equal(p.cursor(246)?.y,plotHeight-plotInset);
  for(const i of [0,245,246,8711,123456,149999])assert.equal(p.pick(p.cursor(i)!.x),i);
  assert.equal(p.valid.length,150000);
});
test('sparse metrics, invalid ranges, or zero-width cells do not draw',()=>{
  assert.equal(telemetryPlot([point(4),point(5,1)],'power',350),null);
  assert.equal(telemetryPlot([point(0,2),point(1,2)],'power',0),null);
  assert.equal(telemetryPlot([point(0,2),point(1,3)],'power',200,-1),null);
  const p=telemetryPlot([point(0,2),point(100000,6)],'power',200,1,Infinity)!;
  assert.equal(p.pick(100),0);
  assert.match(p.path,/L/);
});
test('summary rules keep invalid distances and missing durations out of averages',()=>{
  const vehicle=createVehicle('ebike','commute');
  const ride:RecordedRide={id:'a',name:'A',vehicle,samples:10,chunks:1,preview:[],startLabel:'',endLabel:'',
    startedAt:5000,endedAt:365000,meters:1200,status:'arrived'};
  const other={...ride,vehicle:createVehicle('ebike','two')};
  const rows=[ride,other,ride,ride,{...ride,meters:NaN},{...ride,endedAt:undefined}];
  const stats=rideStatistics(rows);
  assert.equal(stats.count,5);
  assert.equal(stats.meters,6000);
  assert.equal(stats.averageKmh,12);
  assert.equal(hasRideInsights([ride,ride,{...ride,meters:Infinity}]),false);
  assert.equal(hasRideInsights(rows),true);
  const insights=rideInsights(rows)!;
  assert.equal(insights.count,4);
  assert.equal(insights.vehicles.length,1);
  assert.equal(insights.vehicles[0].count,3);
  assert.equal(insights.vehicles[0].typicalSpeedKmh,12);
});

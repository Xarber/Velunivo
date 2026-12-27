// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scatterPlot} from '../src/core/scatterPlot';
import {plotHeight,plotInset,type ChartPoint} from '../src/core/telemetryPlot';

const sample=(at:number,voltage?:number,speedKmh?:number):ChartPoint=>({at,coordinate:[0,0],voltage,speedKmh});
const readings=[sample(80,40,0),sample(90),sample(100,41,20),sample(110,42,60),sample(120,NaN,30),sample(NaN,43,20)];

test('scatter uses paired, finite, original samples and converts only the requested units',()=>{
  const data=scatterPlot(readings,'voltage','speedKmh',300,.5)!;
  assert.deepEqual(data.valid,[0,2,3]);
  assert.deepEqual([data.minX,data.maxX,data.minY,data.maxY],[40,42,0,30]);
  assert.deepEqual(data.cursor(0),{x:40,y:0,px:plotInset,py:plotHeight-plotInset,at:80});
  assert.equal(data.cursor(null),null);
  assert.equal(data.cursor(4),null);
  assert.equal(data.position(1),1);
  assert.equal(data.position(5),3);
  assert.equal(data.pick(0,plotHeight),0);
  assert.equal(data.pick(300,0),3);
  assert.equal(data.pick(150,90),2);
  assert.equal(data.cursor(2)!.px,150);
  assert.equal(data.cursor(3)!.py,plotInset);
  assert.equal(scatterPlot(readings,'voltage','temperature',300),null);
  assert.equal(scatterPlot(readings,'voltage','speedKmh',0),null);
  assert.equal(scatterPlot(readings,'voltage','speedKmh',150,-1),null);
  assert.equal(scatterPlot(readings,'voltage','speedKmh',Infinity),null);
});
test('dense and repeated samples are independently selectable without a node per reading',()=>{
  const records=Array.from({length:150000},(_,i)=>sample(i,38,10));
  const data=scatterPlot(records,'voltage','speedKmh',304)!;
  assert.equal(data.valid.length,records.length);
  assert.equal(data.pick(152,plotHeight/2),0);
  assert.equal(data.path.split('M').length,2);
  assert.equal(data.cursor(149999)?.at,149999);
  assert.equal(data.cursor(149999)?.py,plotHeight/2);
  assert.equal(data.cursor(149999)?.px,152);
  assert.ok(!data.path.includes('NaN'));
});

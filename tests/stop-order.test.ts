// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fastestStopOrder,maxStops,stopMatrixRequest} from '../src/core/stopOrder';
import {defaultProfile} from '../src/core/types';

const matrix=(times:(number|null)[][])=>({
  sources_to_targets:times.map((row,from_index)=>row.map((time,to_index)=>({from_index,to_index,time}))),
});

test('one directed matrix holds fixed endpoints apart from stop positions, including repeated places',()=>{
  const q=stopMatrixRequest([12,42],[12,42],[[13,41],[13,41]],'bike',defaultProfile,{preferBikeLanes:true});
  assert.deepEqual(q.sources,[{lon:12,lat:42},{lon:13,lat:41},{lon:13,lat:41}]);
  assert.deepEqual(q.targets,[{lon:13,lat:41},{lon:13,lat:41},{lon:12,lat:42}]);
  assert.equal(q.costing,'bicycle');
  assert.ok('use_roads' in q.costing_options.bicycle);
  assert.equal(q.costing_options.bicycle.use_roads,.1);
  assert.equal(stopMatrixRequest([1,1],[9,9],[[2,2],[5,5]],'car',defaultProfile,{}).costing,'auto');
  assert.throws(()=>stopMatrixRequest([1,1],[9,9],[[2,91],[5,5]],'car',defaultProfile,{}));
  assert.throws(()=>stopMatrixRequest([1,1],[9,9],[[2,2]],'car',defaultProfile,{}));
});

test('optimizes time, respects one-way streets and keeps tied orders stable',()=>{
  assert.deepEqual(fastestStopOrder(matrix([[20,5,1],[0,30,1],[3,0,4]]),2),[1,0]);
  assert.deepEqual(fastestStopOrder(matrix([[1,4,0],[0,null,5],[9,0,3]]),2),[1,0]);
  assert.equal(fastestStopOrder(matrix([[1,4,0],[0,2,5],[null,0,3]]),2),null);
  assert.equal(fastestStopOrder(matrix([[0,0,0],[0,0,0],[0,0,0]]),2),null);
  assert.throws(()=>fastestStopOrder(matrix([[1,2,0],[0,null,1],[null,0,1]]),2));
});

test('rejects broken, misordered and oversized responses before reordering',()=>{
  const valid=matrix([[1,2,3],[0,1,1],[1,0,1]]);
  for (const bad of [null,{},[],matrix([[0],[1],[2]]),matrix([[1,2,3],[-1,0,0],[3,4,5]]),
    matrix([[NaN,2,2],[1,2,3],[3,4,5]]),{sources_to_targets:valid.sources_to_targets.slice().reverse()}])
    assert.throws(()=>fastestStopOrder(bad,2));
  for (const n of [0,1,2.1,13,64]) assert.throws(()=>fastestStopOrder(valid,n));
});

test('maximum-size trip can reverse all twelve stops without touching either endpoint',()=>{
  const times=Array.from({length:maxStops+1},(_,i)=>Array.from({length:maxStops+1},(_,j)=>
    (i===0?j===11:i===1?j===12:j===i-2)?1:999));
  assert.deepEqual(fastestStopOrder(matrix(times),maxStops),Array.from({length:maxStops},(_,i)=>11-i));
});

test('matches exhaustive search on asymmetric trips including a trap for greedy ordering',()=>{
  for (let n=2;n<=7;n++) {
    const times=Array.from({length:n+1},(_,i)=>Array.from({length:n+1},(_,j)=>(i*31+j*23+i*j*17)%47));
    function score(stops:number[]) {
      return [...stops,n].reduce((sum,j,i)=>sum+times[i===0?0:stops[i-1]+1][j],0);
    }
    const identity=Array.from({length:n},(_,i)=>i);
    function brute(prefix:number[],remaining:number[]):number {
      if(!remaining.length) return score(prefix);
      return Math.min(...remaining.map(k=>brute([...prefix,k],remaining.filter(i=>i!==k))));
    }
    const order=fastestStopOrder(matrix(times),n)??identity;
    assert.deepEqual(order.slice().sort(),identity);
    assert.equal(score(order),brute([],identity));
  }
});

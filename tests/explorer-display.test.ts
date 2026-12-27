// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bestExplorationDay,achievementGroups,emptyExplorationProgress,explorationProgress,mergeProgressChange} from '../src/core/explorationProgress';
import {emptyScratch,visitScratch} from '../src/core/scratchMap';
import type {RecordedRide} from '../src/core/recordings';

test('revisiting the profile cannot republish unchanged progress or lose an existing quest',()=>{
  const past={xp:300,completedAt:1},later={xp:300,completedAt:2};
  const saved={...emptyExplorationProgress(),xp:300,achievements:['week-25','tiles-10'],quests:{'daily:2026-01-01':past}};
  assert.equal(mergeProgressChange(saved,emptyExplorationProgress()),null);
  assert.equal(mergeProgressChange(saved,{...saved,achievements:['tiles-10','week-25'],quests:{'daily:2026-01-01':later}}),null);
  const added=mergeProgressChange(saved,{...saved,xp:200,quests:{'daily:2026-01-02':later}})!;
  assert.equal(added.xp,300);
  assert.deepEqual(added.quests,{'daily:2026-01-01':past,'daily:2026-01-02':later});
  assert.equal(mergeProgressChange(added,saved),null);
  const earlier=mergeProgressChange(added,{...saved,quests:{'daily:2026-01-02':past}})!;
  assert.equal(earlier.quests!['daily:2026-01-02'].completedAt,1);
});
test('retained weekly and distance milestones remain earned, active goals sort by fraction',()=>{
  const now=new Date(2026,3,4,10).getTime();
  const previous={...emptyExplorationProgress(),xp:500,achievements:['week-25','km-100']};
  const index=visitScratch(emptyScratch(),[12,40],now).index;
  const recovered=visitScratch(index,[12,41],now,undefined,true).index;
  const rides=[{meters:9000,status:'arrived'},{meters:7000,status:'recording'}] as RecordedRide[];
  const result=explorationProgress(recovered,rides,previous,now);
  assert.deepEqual(result.values,{tiles:2,week:1,km:9,rides:1});
  assert.equal(result.progress.xp,500);
  const groups=achievementGroups(result);
  assert.deepEqual(groups.complete.map(a=>a.id),['first-tile','km-100','week-25']);
  assert.equal(groups.pending[0].id,'km-10');
  assert.equal(groups.pending.some(a=>a.id==='week-25'),false);
});

test('best day counts local first visits only and keeps the first day for ties',()=>{
  const index=emptyScratch();
  assert.equal(bestExplorationDay(index),undefined);
  for(const [i,d] of [1,2,2,1,2,1].entries()){
    const time=new Date(2026,1,d,i===0?0:23).getTime();
    index.tiles[i]={firstVisited:time,lastVisited:time,approximate:i===4};
    if(i===3)assert.equal(bestExplorationDay(index)?.date.getDate(),1);
  }
  index.tiles.invalid={firstVisited:Infinity,lastVisited:Infinity};
  const day=bestExplorationDay(index)!;
  assert.equal(day.count,3);
  assert.equal(day.date.getDate(),1);
});

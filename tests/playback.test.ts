// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialTransport, transport, replayTime,markerTime,recordedTime} from '../src/core/playback';
import {replayPanel,replayMapPadding,replayClipWidth} from '../src/core/replayLayout';
import {distanceLeft,rideDistanceValue} from '../src/core/rideView';
import type {MemoryLocation,RideMemory} from '../src/core/memories';
import {readMemoryPoints,memoryTimeline,memoryLocationAt,memoryMediaAt,mediaClock} from '../src/core/memoryReplay';

test('a paused, interrupted or ended transport stays still until explicitly restarted',()=>{
  const playing=transport(initialTransport,{type:'toggle'},5400);
  assert.equal(playing.playing,true);
  const a=transport(playing,{type:'tick',ms:200},5400);
  assert.equal(a.elapsed,200);
  const b=transport(a,{type:'rate'},5400);
  const c=transport(b,{type:'tick',ms:1500},5400);
  assert.equal(c.elapsed,3200);
  const paused=transport(c,{type:'pause'},5400);
  assert.equal(transport(paused,{type:'tick',ms:9000},5400),paused);
  const seek=transport(paused,{type:'seek',ms:5150},5400);
  assert.deepEqual(seek,{elapsed:5150,rate:2,playing:false});
  const resumed=transport(seek,{type:'toggle'},5400);
  const end=transport(resumed,{type:'tick',ms:200},5400);
  assert.deepEqual(end,{elapsed:5400,rate:2,playing:false});
  assert.equal(transport(end,{type:'tick',ms:800},5400),end);
  assert.deepEqual(transport(end,{type:'toggle'},5400),{elapsed:0,rate:2,playing:true});
  assert.equal(transport(playing,{type:'toggle'},5400).playing,false);
});

test('jump and invalid clock boundaries never play beyond the archive',()=>{
  const rate4=transport(transport(initialTransport,{type:'rate'},200),{type:'rate'},200);
  assert.equal(rate4.rate,4);
  assert.equal(transport(rate4,{type:'rate'},200).rate,1);
  assert.equal(transport(rate4,{type:'jump',ms:30000},45000).elapsed,30000);
  assert.equal(transport(rate4,{type:'jump',ms:-30000},45000).elapsed,0);
  assert.equal(transport(rate4,{type:'toggle'},0),rate4);
  assert.equal(transport(rate4,{type:'toggle'},NaN),rate4);
  assert.equal(transport(rate4,{type:'seek',ms:NaN},100),rate4);
  assert.equal(replayTime(3755000),'1:02:35');
  assert.equal(replayTime(70000),'1:10');
  assert.equal(replayTime(NaN),'0:00');
  assert.equal(markerTime(2000,602000,900000),600000);
  assert.equal(markerTime(2000,902000,899000),899000);
  assert.equal(markerTime(2000,1999,4000),null);
  assert.equal(markerTime(2000,NaN,4000),null);
});

test('the measured replay viewport always clears Back, the tab bar and phone cutouts',()=>{
  for(const [w,h,top,bottom,left,right] of [
    [320,519,0,0,0,0],[390,795,0,0,0,0],[402,874,62,110,0,0],
    [812,326,0,0,0,0],[844,390,0,80,54,54],[1210,834,24,90,62,0],[834,1210,30,40,0,0],
  ]){
    const insets={top,bottom,left,right};
    const panel=replayPanel(w,h,insets);
    const y=h-bottom-12-panel.expandedHeight;
    assert.ok(y>=top+60,'Back remains operable '+w);
    if(!panel.inlineTools&&!panel.side)assert.ok(y>=top+260,'all four map tools stay visible');
    assert.ok(panel.panelWidth+2*panel.margin<=w-left-right);
    const pad=replayMapPadding(w,h,insets,panel.expandedHeight);
    const center=[pad.left+(w-pad.left-pad.right)/2,pad.top+(h-pad.top-pad.bottom)/2];
    assert.ok(panel.side?center[0]>left+panel.panelWidth+panel.margin:center[1]<y);
  }
});

test('short landscapes keep the map tools above replay and one video beside the controls',()=>{
  const geometry=(w:number,h:number,left=0,right=0)=>replayPanel(w,h,{top:0,bottom:0,left,right});
  for(const panel of [geometry(812,326),geometry(852,320,58,58),geometry(844,341)]){
    assert.ok(panel.headerTools);
    assert.ok(panel.headerWidth>=398);
    const width=replayClipWidth(panel,1,1);
    assert.ok(width>=78&&width<=98);
    assert.ok(panel.panelWidth-28-width-10>=190,'seek and play targets fit');
    for(const count of [0,2,6])assert.equal(replayClipWidth(panel,count,1),0);
    assert.equal(replayClipWidth(panel,1,1.35),0);
  }
  assert.equal(geometry(580,301,40,40).headerTools,false);
  assert.equal(replayClipWidth(geometry(600,280),1,1),0);
  assert.equal(replayClipWidth(geometry(1150,770),1,1),0);
  assert.equal(replayClipWidth(geometry(390,710),1,1),0);
});

const memory:RideMemory={
  schema:1,id:'session',startedAt:1000,endedAt:3500,name:'Guest',ownerId:'a',
  riders:[{id:'a',name:'A'},{id:'b',name:'B'}],locationChunks:2,locations:2,includeVideo:true,media:[],
};
const point:MemoryLocation={riderId:'b',at:1030,coordinate:[11,43]};

test('a local replay reads bounded chunks and preserves intact points after missing or corrupt records',async()=>{
  const sizes:number[]=[];
  const result=await readMemoryPoints({...memory,locationChunks:65},async keys=>{
    sizes.push(keys.length);
    return keys.map(k=>[k,k.endsWith(':0')?'[':k.endsWith(':1')?null:k.endsWith(':2')?'{}':
      k.endsWith(':3')?JSON.stringify([point,{...point,riderId:'removed'},{...point,coordinate:[0,200]},null]):'[]'] as const);
  },()=>true);
  assert.deepEqual(sizes,[32,32,1]);
  assert.deepEqual(result,{points:[point],incomplete:true});
  assert.deepEqual(await readMemoryPoints(memory,async keys=>keys.map(k=>[k,JSON.stringify([point])] as const),()=>true),
    {points:[point,point],incomplete:false});
  assert.equal((await readMemoryPoints(memory,async()=>[],()=>true))?.incomplete,true);
  assert.equal(await readMemoryPoints(memory,async()=>assert.fail(),()=>false),null);
  let live=true;
  assert.equal(await readMemoryPoints(memory,async()=>{live=false;return [];},()=>live),null);
});

test('memory time stays anchored to the active roster, independent of corrupt media or removed riders',()=>{
  const clip={id:'voice',mime:'audio/webm',bytes:2048,riderId:'b',startedAt:2100,endedAt:4700};
  const source={...memory,media:[clip,{...clip,id:'earlier',startedAt:1800,endedAt:2050},
    {...clip,riderId:'gone',endedAt:8888888},{...clip,startedAt:5000},{...clip,bytes:0}]};
  const timeline=memoryTimeline(source,[point,{...point,at:990},{...point,at:NaN}]);
  assert.equal(timeline.duration,3700);
  const track=timeline.tracks[1];
  assert.equal(timeline.tracks[0].locations.length,0);
  assert.equal(memoryLocationAt(track.locations,988),undefined);
  assert.equal(memoryLocationAt(track.locations,1020)?.at,990);
  assert.equal(memoryLocationAt(track.locations,1030),point);
  assert.deepEqual(track.media.map(item=>item.id),['earlier','voice']);
  assert.deepEqual(memoryMediaAt(track.media,2100),[clip]);
  assert.deepEqual(memoryMediaAt(track.media,4700),[]);
  assert.equal(mediaClock(clip,1450),0);
  assert.equal(mediaClock(clip,3100),1);
});

test('Library, report and replay keep matching distances and elapsed clocks',()=>{
  const ride={startedAt:1700000000000,endedAt:1700000800000,lastFixAt:1700000798000};
  assert.equal(recordedTime(ride,798),'13:20');
  assert.equal(recordedTime({...ride,endedAt:undefined}),'13:18');
  assert.equal(recordedTime({startedAt:1},3631.8),'1:00:31');
  assert.equal(recordedTime({startedAt:1}),undefined);
  assert.equal(recordedTime({startedAt:4,endedAt:1}),undefined);
  assert.equal(recordedTime({...ride,endedAt:NaN}),undefined);
  assert.equal(rideDistanceValue(3850,'km'),3.9);
  assert.equal(distanceLeft(3850,'km'),'3.9 km');
  assert.equal(rideDistanceValue(3850,'mi'),2.4);
  assert.equal(distanceLeft(1609.344,'mi'),'1.0 mi');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replayCamera,replayMapPadding,replayPanel} from '../src/core/replayLayout';
test('short landscape players free the timestamps row without shrinking the scrubber or the buttons',()=>{
  const phone={left:0,right:48,top:24,bottom:0};
  for(const height of [271,282,308]){
    const layout=replayPanel(568,height,phone);
    assert.ok(layout.compactTimeline);
    assert.ok(layout.maxHeight>=8*2+44+44+46+2*2);
    assert.ok(layout.panelWidth-28>=182);
  }
  assert.equal(replayPanel(844,340,phone).compactTimeline,false);
  assert.equal(replayPanel(320,568,phone).compactTimeline,false);
});
test('a later first fix fits the route until playback reaches it and respects manual browsing',()=>{
 assert.deepEqual(replayCamera(true,false,false),{follow:false,overview:true});
 assert.deepEqual(replayCamera(true,false,true),{follow:true,overview:false});
 for(const hasFix of [false,true]){
   assert.deepEqual(replayCamera(true,true,hasFix),{follow:false,overview:true});
   assert.deepEqual(replayCamera(false,true,hasFix),{follow:false,overview:true});
   assert.deepEqual(replayCamera(false,false,hasFix),{follow:false,overview:false});
 }
});
test('portrait replay camera clears the measured expanded and collapsed panels',()=>{
 const insets={top:62,bottom:110,left:0,right:0};
 for(const panel of [230,540]){const p=replayMapPadding(402,874,insets,panel),center=p.top+(874-p.top-p.bottom)/2;assert.ok(center<874-insets.bottom-panel);assert.ok(874-p.top-p.bottom>=100);}
});
test('landscape and tablet replay keep position in the uncovered side of the map',()=>{
 for(const [w,h] of [[874,402],[834,1210],[1210,834]]){const p=replayMapPadding(w,h,{top:24,bottom:90,left:62,right:0},540),center=p.left+(w-p.left-p.right)/2;assert.ok(center>p.left);assert.ok(w-p.left-p.right>100);}
});

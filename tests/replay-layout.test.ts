import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replayCamera,replayMapPadding,replayMediaPlacement,replayPanel,replayStop} from '../src/core/replayLayout';
import {scrollSheetBy,sheetBounds,sheetCommand,stopHeight} from '../src/core/sheetGesture';
import {exploreBottomInset} from '../src/core/adaptiveChrome';

test('adding or removing the native map toolbar moves the replay stops and camera together',()=>{
  const height=852,width=393;
  for(const [overlay,tabArea] of [[true,138],[true,90],[false,34]] as const){
    const insets={top:59,left:0,right:0,bottom:exploreBottomInset(tabArea,overlay,false)};
    const hostHeight=height-(overlay?tabArea:0);
    const panel=replayPanel(width,height,insets);
    const bounds=sheetBounds(199,panel.expandedHeight,panel.maxHeight);
    for(const stop of [0,1,2] as const){
      const top=hostHeight-panel.bottom-stopHeight(stop,bounds);
      if(stop===2)assert.equal(top,panel.top);
      else{
        const padding=replayMapPadding(width,height,insets,stopHeight(stop,bounds));
        assert.ok(height-padding.bottom<=top,'Keep map focus clear of playback');
      }
    }
  }
});

test('a pending landscape expansion survives rotation without filling the phone',()=>{
  const portrait=sheetBounds(199,301,435);
  const pending=replayStop(sheetCommand(1,0,true),true);
  assert.equal(stopHeight(replayStop(pending,false),portrait),301);
  assert.equal(replayStop(sheetCommand(1,2,true),true),0);
  assert.equal(replayStop(2,false),2);
  assert.equal(replayStop(1,false),1);
});

test('replays keep a visible map at the middle stop and hand off only excess travel to the list',()=>{
  const phone={top:59,left:0,right:0,bottom:96};
  const panel=replayPanel(393,852,phone);
  const bounds=sheetBounds(199,panel.expandedHeight,panel.maxHeight);
  assert.equal(panel.side,false);
  assert.ok(bounds.compact<bounds.middle&&bounds.middle<bounds.full);
  assert.equal(panel.top+panel.maxHeight+panel.bottom+phone.bottom,852);
  const up=scrollSheetBy(bounds.middle,0,-18,bounds);
  assert.equal(up.offset,0);
  assert.equal(up.height,bounds.middle+18);
  const crossed=scrollSheetBy(up.height,0,up.height-bounds.full-57,bounds);
  assert.deepEqual(crossed,{height:bounds.full,offset:57});
  assert.deepEqual(scrollSheetBy(crossed.height,crossed.offset,75,bounds),{height:bounds.full-18,offset:0});
});

test('wide portrait, landscape and desktop replays stay on one side at full height',()=>{
  const safe={left:32,right:16,top:24,bottom:40};
  for(const [w,h] of [[700,970],[744,1133],[852,393],[1366,800]]){
    const p=replayPanel(w,h,safe);
    assert.ok(p.side&&p.panelWidth<=390);
    assert.ok(p.panelWidth+p.margin*2<=(w-safe.left-safe.right)*.7);
    assert.equal(h-safe.bottom-p.bottom-p.maxHeight,p.top);
    assert.ok(p.top>=safe.top+60);
  }
});

test('the Memory header leaves the compact tilt and satellite buttons tappable',()=>{
  for(const [w,h,left,right] of [[314,681,0,0],[320,568,0,0],[375,666,0,0],[681,314,58,50],[768,980,15,12]]){
    const panel=replayPanel(w,h,{left,right,top:32,bottom:40});
    assert.ok(panel.memoryHeaderWidth>=44+10+120);
    assert.ok(left+12+panel.memoryHeaderWidth+10<=w-right-12-96);
  }
});

test('a short screen scrolls clips that would hide the rider list',()=>{
  const frame=(w:number,h:number)=>replayPanel(w,h,{left:0,right:0,top:0,bottom:0});
  assert.ok(replayMediaPlacement(frame(844,341),1,1).width>=78);
  assert.ok(replayMediaPlacement(frame(844,341),1,1.4).scroll);
  assert.ok(replayMediaPlacement(frame(568,247),1,1).scroll);
  assert.ok(replayMediaPlacement(frame(390,795),2,1).scroll);
  assert.equal(replayMediaPlacement(frame(390,795),1,1).scroll,false);
  assert.equal(replayMediaPlacement(frame(568,247),0,1).scroll,false);
});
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

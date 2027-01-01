// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {browserSidePanel,browserToolbar,compactTripLayout,exploreBottomInset,mapHeaderTop,rideSheetLayout,ridePanelLayout,rideSummaryLimit,sharedTripLayout,welcomeLayout} from '../src/core/adaptiveChrome';

test('compact directions retain their own space when the phone is short or text is larger',()=>{
  assert.deepEqual(compactTripLayout(370,104,1),{gripOnly:false,valuesOnly:false});
  assert.deepEqual(compactTripLayout(276,88,1),{gripOnly:true,valuesOnly:false});
  assert.deepEqual(compactTripLayout(276,0,1.3),compactTripLayout(276,125,1.3));
  assert.deepEqual(compactTripLayout(276,106,1),{gripOnly:true,valuesOnly:false});
  assert.deepEqual(compactTripLayout(276,125,1.3),{gripOnly:true,valuesOnly:true});
  assert.deepEqual(compactTripLayout(238,108,1),{gripOnly:true,valuesOnly:true});
});

test('a live trip invitation, connection status and long labels share the same bounded map column',()=>{
  for(const [width,height,left,right] of [[568,320,0,48],[568,320,48,0],[844,390,59,59],[1366,900,0,0]]){
    const safe={top:24,bottom:16,left,right};
    const frame=sharedTripLayout(width,height,safe,480);
    assert(frame.side && frame.unified);
    assert(frame.maxHeight+frame.top+frame.bottom<=height);
    assert(frame.padding.left>=frame.left+frame.column);
    assert(width-left-right-frame.padding.left-frame.padding.right>160);
    assert(frame.padding.top+frame.padding.bottom<height);
  }
  const safe={top:48,bottom:34,left:0,right:0};
  const phone=sharedTripLayout(390,844,safe,210);
  assert(!phone.side&&!phone.unified);
  assert.equal(phone.column+phone.left*2,390);
  assert(phone.padding.bottom>210+safe.bottom);
  const narrow=sharedTripLayout(320,400,safe,600);
  assert(!narrow.side && narrow.unified);
  assert(narrow.padding.top+narrow.padding.bottom<400);
});

test('landscape tour makes room for text and scrolling actions on the smallest screens',()=>{
  const phone={left:0,right:48,top:24,bottom:0};
  assert.deepEqual(welcomeLayout(568,320,1,phone),
    {wide:true,compact:true,stackActions:false,scrollActions:false,textFirst:false});
  assert(welcomeLayout(844,390,1.9,{...phone,left:59}).wide);
  const zoom=welcomeLayout(568,320,2,phone);
  assert(!zoom.wide && zoom.stackActions && zoom.textFirst && zoom.scrollActions);
  assert(welcomeLayout(455,285,1,{...phone,bottom:12}).scrollActions);
  const portrait=welcomeLayout(390,844,1,{...phone,right:0});
  assert(!portrait.wide&&!portrait.compact&&!portrait.textFirst&&!portrait.scrollActions);
  const desktop=welcomeLayout(1440,900,1,phone);
  assert(desktop.wide&&!desktop.compact);
});

test('landscape and roomier portrait browsers keep an interactive map alongside the sheet',()=>{
  assert.equal(browserSidePanel(402,874),false);
  assert.equal(browserSidePanel(874,402),true);
  assert.equal(browserSidePanel(699,920),false);
  assert.equal(browserSidePanel(700,520),true);
  assert.equal(browserSidePanel(1024,480),true);
  assert.equal(browserSidePanel(1440,900),true);
});

test('a short landscape phone leaves the right side for riding, with room for the map toolbar',()=>{
  for(const [width,height,overlay,left,right,top] of [
    [480,320,260,0,0,20], [568,320,263,0,48,24], [667,375,341,0,0,0],
    [812,375,354,44,44,0], [874,402,381,59,59,0], [891,411,355,0,48,24],
    [1024,480,451,16,16,12],
  ]){
    for(const kind of ['home','recording','navigation'] as const){
      const layout=ridePanelLayout(width,height,overlay,{left,right,top},kind,114);
      assert(layout.floating && layout.short);
      assert(layout.left>left && layout.panelTop>top);
      assert(layout.column>=235);
      assert(layout.mapLeft>layout.left+layout.column);
      assert(width-layout.mapLeft-layout.mapRight>=135);
      assert(layout.full>145);
      assert.equal(layout.full+layout.bottom+layout.panelTop,overlay);
      if(layout.toolsOnMap){
        const toolbarWidth=kind==='navigation'?240:192;
        assert(layout.left+layout.column+12+toolbarWidth+12<=width-right);
        assert.equal(layout.bottom,12);
      }else assert(layout.bottom>=60);
    }
  }
});

test('larger screens can keep the next turn above the sheet, while portrait phones expand to both edges',()=>{
  const insets={top:24,left:0,right:0};
  for(const kind of ['recording','navigation'] as const){
    for(const [w,h] of [[1024,768],[820,1180],[1366,840]]){
      const layout=ridePanelLayout(w,h,h-34,insets,kind,120);
      assert(layout.floating&&!layout.short);
      assert(layout.column<=390);
      assert(layout.panelTop>=(kind==='navigation'?layout.top+120:layout.top));
      assert(layout.full>=400);
    }
    const phone=ridePanelLayout(390,844,810,{...insets,top:58},kind);
    assert(!phone.floating&&!phone.short);
    assert.equal(phone.left*2+phone.column,390);
    assert.equal(phone.bottom,12);
  }
});

test('short summaries keep an expansion target, then reserve space for scrolling',()=>{
  assert.equal(rideSummaryLimit(320,60,false),260);
  assert.equal(rideSummaryLimit(320,60,true),200);
  assert.equal(rideSummaryLimit(193,60,true),110);
  assert.equal(rideSummaryLimit(136,60,true),76);
  assert.equal(rideSummaryLimit(15,27,true),0);
});

test('Explore counts the system navigation inset once with buttons, gestures or floating tabs',()=>{
  for(const inset of [0,24,34,48]){
    const gap=rideSheetLayout(412,784,40,1,false,false,20).bottom;
    assert.equal(gap+exploreBottomInset(inset,false,false),12);
    assert.equal(gap+exploreBottomInset(inset,false,true),12+inset);
    assert.equal(gap+exploreBottomInset(inset,true,false),12+inset);
    assert.equal(gap+exploreBottomInset(inset,true,true),12+inset);
  }
});

test('a narrow browser keeps the normal portrait stack only if it clears the sheet',()=>{
  const headerTop=mapHeaderTop(375,0);
  assert.deepEqual(browserToolbar(headerTop,763,148),{rowTop:undefined,showStatus:true});
  assert.deepEqual(browserToolbar(headerTop,763,458),{rowTop:162,showStatus:true});
  assert.deepEqual(browserToolbar(headerTop,519,377),{rowTop:68,showStatus:false});
});
test('a tall form leaves room for controls between the logo and the sheet at each safe inset',()=>{
  for(const inset of [0,20,45])for(const height of [420,519,763,881]){
    const header=mapHeaderTop(375,inset);
    for(let sheet=140;sheet<=height-header-134;sheet++){
      const {rowTop}=browserToolbar(header,height,sheet);
      const top=rowTop??header+154;
      assert.ok(top>=header+60);
      assert.ok(top+(rowTop===undefined?200:52)<=height-sheet-22);
    }
  }
});

test('landscape fits the sheet between the weather label and the toolbar above the real tab overlay',()=>{
  const regular=rideSheetLayout(750,326,8,1,true,true,20);
  assert.equal(regular.bottom,62);
  assert.equal(regular.limit,196);
  assert.equal(regular.keepWeather,true);
  assert.equal(regular.stack,false);
  assert.equal(regular.column+20<750,true);
  const expanded=rideSheetLayout(750,326,8,2.1,true,true,20);
  assert.ok(expanded.column>regular.column && expanded.column<510);
  assert.equal(expanded.stack,false);
  for (const sheet of [regular,expanded]){
    const center = 62 + sheet.mapLeft + (750-sheet.mapLeft-60)/2;
    assert.ok(center > 62 + sheet.column + 20 + 40);
    assert.ok(center < 874-62-60-40);
  }
  assert.equal(rideSheetLayout(532,249,8,2.4,true,true,20).keepWeather,false);
});
test('bigger text can use full width on small phones without changing ordinary portrait actions',()=>{
  assert.equal(rideSheetLayout(402,753,70,1,false,false,20).stack,false);
  assert.equal(rideSheetLayout(402,753,70,2,false,false,20).stack,true);
  for(const height of [340,410,584,854]){
    const panel=rideSheetLayout(390,height,65,1,false,false,20);
    assert.ok(panel.limit+panel.bottom+65+60<=height);
    assert.equal(panel.column,350);
  }
  assert.equal(rideSheetLayout(1080,1100,70,1,false,true,20).column,390);
});

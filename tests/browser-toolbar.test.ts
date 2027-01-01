// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {browserSidePanel,browserToolbar,exploreBottomInset,mapHeaderTop,rideSheetLayout} from '../src/core/adaptiveChrome';

test('only roomy browser layouts keep the map alongside a fully expanded floating sheet',()=>{
  assert.equal(browserSidePanel(402,874),false);
  assert.equal(browserSidePanel(874,402),false);
  assert.equal(browserSidePanel(699,920),false);
  assert.equal(browserSidePanel(700,520),true);
  assert.equal(browserSidePanel(1024,480),true);
  assert.equal(browserSidePanel(1440,900),true);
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

// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {browserToolbar,mapHeaderTop} from '../src/core/adaptiveChrome';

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

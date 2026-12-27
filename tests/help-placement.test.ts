// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {helpPlacement} from '../src/core/helpPlacement';

test('help panels stay readable and entirely in view even with a short viewport',()=>{
  for(const [w,h] of [[320,568],[568,320],[390,814],[720,275],[1280,720],[172,146]]){
    for(const x of [0,(w-44)/2,w-44])for(const y of [0,(h-44)/2,h-44]){
      const pos=helpPlacement({left:x,right:x+44,top:y,bottom:y+44},w,h);
      const top=pos.top??h-pos.bottom!-pos.maxHeight;
      assert.ok(top>=12&&top+pos.maxHeight<=h-12);
      assert.ok(pos.left>=12&&pos.left+pos.width<=w-12&&pos.width<=420);
      assert.ok(pos.maxHeight>=Math.min(h-32,210));
    }
  }
});
test('a taller viewport places the help panel next to its button',()=>{
  assert.equal(helpPlacement({top:60,bottom:104,left:40,right:84},390,750).top,104);
  assert.equal(helpPlacement({top:600,bottom:644,left:320,right:364},390,750).bottom,150);
});

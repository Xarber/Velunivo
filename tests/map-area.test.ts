import {test} from 'node:test';import assert from 'node:assert/strict';
import {areaBounds,validateArea,areaDimensions,downloadAreaLayout} from '../src/core/mapArea';

test('map download targets the visible square after rotating or resizing',()=>{
  for(const [width,height,top,bottom] of [
    [520,263,24,0],[480,276,12,16],[844,390,0,21],[1280,790,0,0],
    [320,475,24,0],[390,844,59,83],[768,1024,30,20],
  ]){
    const {rect,fitPadding,form,horizontal}=downloadAreaLayout(width,height,top,bottom);
    assert.equal(horizontal,width>height);
    assert.equal(rect.width,rect.height);
    assert(rect.width>=120);
    assert(rect.y>=top+56 && rect.y+rect.height<=height-bottom);
    assert(form.top>=top && form.top+form.height<=height-bottom);
    assert(form.left>0 && form.left+form.width<width);
    assert(horizontal ? rect.x>form.left+form.width : rect.y+rect.height<form.top);
    assert.deepEqual(fitPadding,{left:rect.x,top:rect.y,
      right:width-rect.x-rect.width,bottom:height-rect.y-rect.height});
  }
});
test('download bounds use projected frame corners and enforce coverage limits',()=>{const bounds=areaBounds([12.5,41.8],[12.6,41.9]);assert.deepEqual(bounds,[12.5,41.8,12.6,41.9]);assert.deepEqual(areaBounds([12.6,41.9],[12.5,41.8]),bounds);assert.ok(areaDimensions(bounds).width>8000);assert.deepEqual(validateArea(bounds),bounds);assert.throws(()=>validateArea([12,41,13,42]));assert.throws(()=>areaBounds([NaN,45],[9,46]));assert.throws(()=>areaBounds([179,45],[-179,46])&&validateArea([-179,45,179,46]));});

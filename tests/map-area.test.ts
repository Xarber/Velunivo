import {test} from 'node:test';import assert from 'node:assert/strict';
import {areaBounds,validateArea,areaDimensions,createAreaAnchor,downloadAreaLayout,cropMatchesMap,pickerPadding,mapEditorHeader} from '../src/core/mapArea';

test('download editor keeps a separate Back target when the keyboard leaves only one line',()=>{
  assert.equal(mapEditorHeader(178,332,1),'above');
  assert.equal(mapEditorHeader(138,332,1),'beside');
  assert.equal(mapEditorHeader(178,332,1.3),'beside');
  assert.equal(mapEditorHeader(310,244,1.5),'beside');
  assert.equal(mapEditorHeader(360,390,1.5),'above');
});

test('MapLibre keeps room for a street when the saved-place header leaves a short map',()=>{
  assert.equal(pickerPadding({width:568,height:0}),undefined);
  assert.equal(pickerPadding({width:0,height:220}),undefined);
  for(const height of [144,196,220,272]){
    const pad=pickerPadding({width:568,height});
    assert.ok(pad);
    assert.ok(height-pad.top-pad.bottom>=height*2/3);
    assert.equal(pad.top,pad.bottom);
    // Viewport changes must not create spurious camera fits after manual panning.
    assert.equal(pad,pickerPadding({width:812,height:270}));
  }
});

test('MapLibre respects custom download bounds only when the map and its crop agree',()=>{
  const view={width:568,height:320}, {rect,fitPadding}=downloadAreaLayout(568,320,24,49,0,48);
  assert.equal(pickerPadding(view,rect),undefined);
  assert.equal(pickerPadding({width:320,height:568},rect,fitPadding),undefined);
  assert.equal(pickerPadding(view,rect,fitPadding),fitPadding);
  assert.equal(pickerPadding(view,undefined,fitPadding),fitPadding);
});

test('download area ignores the unmeasured map and the stale viewport during rotation',()=>{
  const {rect,fitPadding}=downloadAreaLayout(890,402,0,85,62,62);
  assert.equal(cropMatchesMap({width:0,height:0},rect,fitPadding),false);
  assert.equal(cropMatchesMap({width:402,height:890},rect,fitPadding),false);
  assert.equal(cropMatchesMap({width:890,height:400},rect,fitPadding),false);
  assert.equal(cropMatchesMap({width:890,height:402},rect,fitPadding),true);
  assert.equal(cropMatchesMap({width:889.67,height:402},rect,fitPadding),true);
  assert.equal(cropMatchesMap({width:890,height:402},{...rect,x:rect.x-1},fitPadding),false);
  assert.equal(cropMatchesMap({width:890,height:402},{...rect,height:0},fitPadding),false);
});

test('flat selection keeps the same working area with the cutout on either side',()=>{
  for(const [w,h,l,r] of [[926,428,59,59],[812,375,44,0],[812,375,0,44],[1024,768,0,74],[390,844,0,0]]){
    const layout=downloadAreaLayout(w,h,0,78,l,r);
    const safe=downloadAreaLayout(w-l-r,h,0,78);
    assert.deepEqual(layout.rect,{...safe.rect,x:safe.rect.x+l});
    assert.equal(layout.form.left,safe.form.left+l);
    assert.equal(layout.form.width,safe.form.width);
    assert(layout.fitPadding.right>=r);
    assert.equal(cropMatchesMap({width:w,height:h},layout.rect,layout.fitPadding),true);
  }
});

test('a keyboard or rotation restores the user-selected area, not the initial GPS box',()=>{
  const anchor=createAreaAnchor();
  anchor.sample([9,45,9.01,45.01]);
  assert.equal(anchor.restore(),undefined);
  assert.equal(anchor.canFollow(),true);
  anchor.move();
  assert.equal(anchor.canFollow(),false);
  anchor.sample([9.1,45.6,9.12,45.62]);
  // The keyboard, a resize and a new GPS fix can all cause unprojection.
  for(let i=0;i<3;i++)anchor.sample([9,45,9.01,45.01]);
  assert.deepEqual(anchor.restore(),[9.1,45.6,9.12,45.62]);
  anchor.move();
  anchor.move();
  anchor.sample([9.15,45.61,9.17,45.63]);
  assert.deepEqual(anchor.restore(),[9.15,45.61,9.17,45.63]);
});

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

// SPDX-License-Identifier: AGPL-3.0-only
// Disposable guest profile with a scrollable bookmark list and an isolated memory.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {seedGuestHistory} from './qa/guest-history.mjs';
import {checkPositionFixture} from './testing/position-fixture.mjs';

const {chromium,webkit} = createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE || import.meta.url)('playwright');
const useWebKit=process.env.BROWSER==='webkit';
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8082').origin;
const output = process.env.VELUNIVO_CHECK_DIR;
const baseline=process.env.BASELINE==='1';
const browser=await (useWebKit?webkit.launch():chromium.launch({
  channel:process.env.CHROME_CHANNEL||undefined,
  args:['--disable-background-networking','--disk-cache-size=8192000'],
}));
if(output)await mkdir(output,{recursive:true});
const context=await browser.newContext({
  locale:'en-US',viewport:{width:390,height:844},serviceWorkers:'block',
  colorScheme:process.env.DARK==='1'?'dark':'light',
  reducedMotion:process.env.REDUCE==='1'?'reduce':'no-preference',
  permissions:['geolocation'],geolocation:{latitude:45.4642,longitude:9.19,accuracy:7},
});
const errors=[];
const page=await context.newPage();
page.on('pageerror',e=>errors.push(e.name));
page.setDefaultTimeout(16000);
const button=name=>page.getByRole('button',{name,exact:true}).first();
const capture=async name=>{
  await page.waitForTimeout(380);
  if(output)await page.screenshot({path:join(output,name+'.png')});
};
async function assertReachable(el){
  assert.ok(await el.evaluate(node=>{
    const rect=node.getBoundingClientRect();
    return rect.width>=43&&rect.height>=43&&rect.left>=0&&rect.right<=innerWidth&&
      [rect.top+2,rect.top+rect.height/2,rect.bottom-2].every(y=>node.contains(document.elementFromPoint(rect.x+rect.width/2,y)));
  }),'Button obscured, clipped or too small: '+await el.getAttribute('aria-label'));
}
async function seed(){
  await seedGuestHistory(page,origin,2);
  await page.evaluate(async()=>{
    // A silent local test clip. No microphone, camera, account or media upload.
    const canvas=document.createElement('canvas');
    canvas.width=96;canvas.height=64;
    const brush=canvas.getContext('2d');
    const stream=canvas.captureStream(10);
    const mimeType=['video/webm','video/mp4'].find(type=>MediaRecorder.isTypeSupported(type));
    if(!mimeType)throw new Error('No supported silent clip format');
    const recorder=new MediaRecorder(stream,{mimeType});
    const recorded=new Promise(resolve=>{recorder.ondataavailable=event=>resolve(event.data);});
    recorder.start();
    for(let i=0;i<15;i++){
      brush.fillStyle=i%2?'#007F6D':'#198979';
      brush.fillRect(0,0,96,64);
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    recorder.stop();
    const clip=await recorded;
    stream.getTracks().forEach(track=>track.stop());
    if(!clip?.size)throw new Error('Empty test clip');
    const files=await new Promise((resolve,reject)=>{
      const open=indexedDB.open('velunivo-memories',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('chunks',{keyPath:['id','index']});
      open.onsuccess=()=>resolve(open.result);
      open.onerror=()=>reject(open.error);
    });
    const bytes=await clip.arrayBuffer();
    const write=files.transaction('chunks','readwrite');
    write.objectStore('chunks').put({id:'local-clip',index:0,bytes});
    await new Promise((resolve,reject)=>{write.oncomplete=resolve;write.onabort=()=>reject(write.error);});
    files.close();
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('velunivo-data');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    const tx=db.transaction('values','readwrite');
    const data=tx.objectStore('values');
    const req=data.get('ride-summary-v1:guest-0');
    req.onsuccess=()=>{
      const ride=JSON.parse(req.result);
      const put=(key,value)=>data.put(JSON.stringify(value),key);
      const startedAt=ride.startedAt;
      const preview=ride.preview;
      ride.bookmarks=[{id:'one',name:'Water stop',timestamp:startedAt+120000,coordinate:preview[10]},
        ...Array.from({length:10},(_,i)=>({id:'extra-'+i,name:'Stop '+(i+1),timestamp:startedAt+150000+i*30000,coordinate:preview[11+i]}))];
      put('ride-summary-v1:guest-0',ride);
      const riders=[{id:'guest-A',name:'Guest A'},{id:'guest-B',name:'Guest B'}];
      const id='test-visit';
      const points=preview.flatMap((coordinate,i)=>riders.map((r,j)=>({
        coordinate:[coordinate[0]+j*.001,coordinate[1]],riderId:r.id,at:startedAt+i*78,
      })));
      put('memory-ids-v1',[id]);
      put('memory-summary-v1:'+id,{schema:1,id,startedAt,endedAt:startedAt+5500,
        name:'City park',includeVideo:true,ownerId:riders[0].id,preview,locationChunks:1,locations:points.length,riders,
        media:[{id:'local-clip',mime:mimeType,riderId:riders[0].id,startedAt,endedAt:startedAt+1500,bytes:bytes.byteLength}]});
      put('memory-locations-v1:'+id+':0',points);
    };
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    db.close();
  });
}
// The Explore tab can remain mounted underneath the Library stack.
const replaySheet=page.getByTestId('explore-sheet').filter({has:page.getByTestId('replay-transport')});
async function checkReplaySheet(range){
  const sheet=replaySheet;
  const grip=sheet.getByTestId('explore-sheet-grip');
  const body=sheet.getByTestId('explore-sheet-scroll');
  const position=()=>sheet.evaluate(el=>({
    height:el.getBoundingClientRect().height,
    offset:el.querySelector('[data-testid="explore-sheet-scroll"]').scrollTop,
    timeline:el.querySelector('input[type="range"]').getBoundingClientRect().top,
  }));
  const surface=await sheet.elementHandle(),list=await body.elementHandle();
  const before=await position();
  await body.hover();
  await page.mouse.wheel(0,30);
  await page.waitForFunction(([el,h])=>el.getBoundingClientRect().height>h+3,[surface,before.height]);
  assert.equal((await position()).offset,0,'The list must stay at the top until the panel fills the available space');
  await page.waitForTimeout(500);
  const full=await position();
  assert.ok(full.height>before.height+80,'Full phone panel');
  await assertReachable(button('Back to recorded rides'));
  await body.hover();
  await page.mouse.wheel(0,90);
  await page.waitForFunction(el=>el.scrollTop>10,list);
  const scrolled=await position();
  assert.ok(Math.abs(full.timeline-scrolled.timeline)<1,'Timeline stays pinned when reading details');
  await assertReachable(button('Replay'));
  await capture('full-details');
  await page.mouse.wheel(0,-35);
  await page.waitForFunction(([el,y])=>el.scrollTop<y,[list,scrolled.offset]);
  const reversed=await position();
  assert.ok(reversed.offset>0&&Math.abs(full.height-reversed.height)<1,'Scroll back through the list before reducing height');
  await page.mouse.wheel(0,-165);
  await page.waitForFunction(([el,h])=>el.getBoundingClientRect().height<h-4,[surface,full.height]);
  await page.waitForTimeout(450);
  assert.equal((await position()).offset,0);
  await button('Collapse replay').click();
  await button('Expand replay').waitFor();
  await assertReachable(button('Replay'));
  const low=(await sheet.boundingBox()).height;
  assert.ok(low<before.height-50,'Collapse to just the playback controls');
  const handle=await grip.boundingBox();
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
  await page.mouse.down();
  await page.mouse.move(handle.x+handle.width/2,handle.y-145,{steps:10});
  const dragged=(await sheet.boundingBox()).height;
  assert.ok(dragged>low+100&&dragged<before.height,'Handle follows the pointer before release');
  await page.waitForTimeout(140);
  await page.mouse.up();
  await page.waitForTimeout(420);
  const track=await range.boundingBox();
  const height=(await sheet.boundingBox()).height;
  await page.mouse.move(track.x+4,track.y+track.height/2);
  await page.mouse.down();
  await page.mouse.move(track.x+track.width*.69,track.y-15,{steps:12});
  await page.mouse.up();
  await page.waitForTimeout(350);
  assert.ok(Number(await range.inputValue())>400000,'Diagonal timeline seek');
  assert.ok(Math.abs((await sheet.boundingBox()).height-height)<1,'Seeking must not resize the sheet');
  await range.press('Home');
  console.log('Replay drag, expansion, scroll handoff, pinned timeline and diagonal seek passed');
}
try {
  if(useWebKit)await checkPositionFixture(page,origin,{latitude:45.4642,longitude:9.19,accuracy:7});
  await seed();
  await page.goto(origin+'/?openApp=1',{waitUntil:'domcontentloaded',timeout:45000});
  await button('Skip tour').click();
  await button('Record trip').waitFor();
  await page.getByText('Library',{exact:true}).last().click();
  await page.getByRole('button',{name:/Replay$/}).first().click();
  await button('Back to recorded rides').waitFor();
  await page.getByText('Water stop',{exact:true}).first().waitFor();
  await capture('record');
  const range=page.getByRole('slider',{name:'Replay timeline',exact:true});
  if(!baseline){
    await assertReachable(button('Back to recorded rides'));
    await checkReplaySheet(range);
    await button('Jump to bookmark · Water stop · 2:00').click();
    assert.equal(await range.inputValue(),'120000');
    await range.press('ArrowRight');
    assert.equal(await range.inputValue(),'125000');
    await range.press('Home');
    assert.equal(await range.inputValue(),'0');
    await range.scrollIntoViewIfNeeded();
    const track=await range.boundingBox();
    await page.mouse.click(track.x+track.width*.5,track.y+track.height*.5);
    assert.ok(Math.abs(Number(await range.inputValue())-399000)<10000,'Pointer seek');
    await range.press('Home');
  }
  await button('Replay').click();
  await button('Pause').waitFor();
  if(!baseline){
    await page.waitForFunction(()=>Number(document.querySelector('input[type="range"]').value)>0);
    // Browser visibility signal is simulated, no physical iOS call is involved.
    await page.evaluate(()=>{
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await button('Replay').waitFor();
    const stopped=await range.inputValue();
    await page.evaluate(()=>{
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(500);
    assert.equal(await range.inputValue(),stopped);
  }else await button('Pause').click();
  await button('Forward 30 seconds').click();
  await capture('forward');
  if(!baseline){
    await page.setViewportSize({width:1366,height:900});
    await capture('desktop');
    const middle=await replaySheet.boundingBox();
    const handle=replaySheet.getByTestId('explore-sheet-grip');
    await handle.click();
    await capture('desktop-expanded');
    const tall=await replaySheet.boundingBox();
    assert.ok(tall.height>middle.height+60&&tall.width<=390&&tall.x+tall.width<500,
      'Expanding on desktop keeps the map beside the controls');
    await assertReachable(button('Back to recorded rides'));
    await assertReachable(button('Replay'));
    await handle.click();
    await page.waitForTimeout(380);
    assert.ok(Math.abs((await replaySheet.boundingBox()).height-middle.height)<2,'Restore the floating panel');
  }
  await page.setViewportSize({width:812,height:375});
  await capture('wide');
  if(!baseline)await assertReachable(button('Back to recorded rides'));
  await button('Collapse replay').click();
  await capture('min');
  if(!baseline){
    const overview=button('Show full route');
    await assertReachable(overview);
    const top=await overview.boundingBox(),play=await button('Replay').boundingBox();
    assert.ok(top.y+top.height<=play.y,'Map actions fit on the upper row');
  }
  await button('Expand replay').click();
  if(!baseline){
    // Rotate immediately after expansion to interrupt the old spring.
    // Reserve the 24 points normally consumed by a phone status bar, too.
    for (const height of [320,296]) {
      await page.setViewportSize({width:568,height});
      await capture('short-ride-'+height);
      for(const action of ['Replay','Forward 30 seconds','Back 30 seconds','Collapse replay']){
        await assertReachable(button(action));
      }
    }
    await button('Collapse replay').click();
    await capture('short-ride-folded');
    await assertReachable(button('Replay'));
    await button('Expand replay').click();
  }
  await page.setViewportSize({width:320,height:568});
  await capture('small');
  if(!baseline){
    await assertReachable(button('Back to recorded rides'));
    assert.ok((await replaySheet.boundingBox()).y>100,'Returning to portrait keeps the map in view');
    await assertReachable(button('Replay'));
    assert.ok((await button('Replay').boundingBox()).height<=58,'No vertical lettering');
    assert.ok((await button('Replay').boundingBox()).width>106);
  }
  await button('Back to recorded rides').click();
  await page.setViewportSize({width:390,height:844});
  await page.getByText('Library',{exact:true}).last().click();
  await page.goto(origin+'/offline/memories?id=test-visit',{waitUntil:'domcontentloaded',timeout:30000});
  await button('Back to Memories').waitFor();
  if(!baseline)await replaySheet.getByTestId('explore-sheet-grip').waitFor();
  await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
  await capture('memory');
  if(!baseline){
    await assertReachable(button('Back to Memories'));
    await page.setViewportSize({width:314,height:681});
    await capture('narrow-memory');
    const tilt=button('Use 3D tilted map');
    await assertReachable(tilt);
    await assertReachable(button('Use satellite map'));
    const caption=await page.getByText('Replay · recorded data',{exact:true}).last().boundingBox();
    assert.ok(caption.x+caption.width+20<=(await tilt.boundingBox()).x,'Memory caption clears the map buttons');
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(380);
  }
  await button('Replay').click();
  await button('Pause').waitFor();
  const original=await page.locator('video').elementHandle();
  await page.setViewportSize({width:844,height:390});
  await capture('memory-wide');
  if(!baseline){
    await assertReachable(button('Back to Memories'));
    await assertReachable(button('Pause'));
    assert.ok(await original.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return el.isConnected&&r.width>65&&r.height>42&&
        [r.top+3,r.bottom-3].every(y=>el.contains(document.elementFromPoint(r.left+r.width/2,y)));
    }),'The same movie remains visible while using playback controls in landscape');
    await page.waitForFunction(()=>document.querySelector('video')?.currentTime>0.1);
    await button('Collapse replay').click();
    await page.locator('video').waitFor({state:'detached'});
    await button('Expand replay').click();
  }
  await button('Replay').waitFor({timeout:8000});
  if(!baseline){
    assert.equal(await range.inputValue(),'5500');
    await page.setViewportSize({width:568,height:296});
    await capture('short-memory');
    await assertReachable(button('Replay'));
    await page.setViewportSize({width:844,height:390});
    await range.press('Home');
    await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
    await button('Replay').click();
    await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.08);
    await page.getByText('Settings',{exact:true}).last().click();
    await page.getByPlaceholder('Search settings').waitFor();
    assert.equal(await page.locator('video').count(),0);
  }
  assert.deepEqual(errors,[]);
  console.log('Recorded ride, memory and landscape reached.');
} catch(e) {
  console.log((await page.locator('body').innerText()).slice(0,350),errors);
  await capture('failure').catch(()=>{});
  throw e;
} finally {await browser.close();}

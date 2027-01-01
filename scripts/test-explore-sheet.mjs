// SPDX-License-Identifier: AGPL-3.0-only
// Against a loopback production export. No user cookies or device coordinates.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';

const {chromium}=createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE||import.meta.url)('playwright');
const origin=new URL(process.argv[2]||'http://127.0.0.1:8898');
const output=process.env.VELUNIVO_CHECK_DIR;
if(output)await mkdir(output,{recursive:true});
assert(['localhost','127.0.0.1','[::1]'].includes(origin.hostname));
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined});
try {
  for(const touch of [false,true]) {
    const context=await browser.newContext({
      viewport:{width:402,height:874},hasTouch:touch,isMobile:touch,locale:'en-US',
      reducedMotion:touch?'reduce':'no-preference',serviceWorkers:'block',
      geolocation:{latitude:45.464683,longitude:9.190111,accuracy:6},permissions:['geolocation'],
    });
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const button=name=>page.getByRole('button',{name,exact:true});
    const panel=page.getByTestId('explore-sheet');
    const grip=page.getByTestId('explore-sheet-grip');
    const weather=page.getByRole('button',{name:/Ride weather/}).first();
    page.setDefaultTimeout(10000);
    await page.goto(new URL('/?openApp=1',origin).href,{waitUntil:'domcontentloaded'});
    await button('Let’s ride').or(button('Skip tour')).first().click();
    const plan=panel.getByRole('button',{name:/^(Plan a ride|Plan bicycle & car routes)$/});
    const record=panel.getByRole('button',{name:'Record trip',exact:true});
    await plan.waitFor();
    await weather.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(500);
    const cdp=await context.newCDPSession(page);
    const frame=async()=>{const r=await panel.boundingBox();assert(r);return r;};
    async function gesture() {
      const handle=await grip.boundingBox();
      assert(handle);
      const x=Math.round(handle.x+handle.width/2);
      const y=Math.round(handle.y+handle.height/2);
      const send=(type,dy=0)=>cdp.send('Input.dispatchTouchEvent',{
        type,touchPoints:type==='touchEnd'?[]:[{x,y:y+dy,id:1}],
      });
      if(touch)await send('touchStart');
      else {await page.mouse.move(x,y);await page.mouse.down();}
      return {
        async move(dy) {
          if(touch)await send('touchMove',dy);
          else await page.mouse.move(x,y+dy);
          await page.waitForTimeout(80);
          return frame();
        },
        async end(delay=400){
          if(touch)await send('touchEnd');
          else await page.mouse.up();
          await page.waitForTimeout(delay);
          return frame();
        },
      };
    }
    const initial=await frame();
    const anchor=await record.boundingBox();
    const brand=await weather.boundingBox();
    assert(anchor && brand);
    async function checkFooter(){
      const box=await record.boundingBox();
      assert(box && Math.abs(box.y-anchor.y)<2 && Math.abs(box.height-anchor.height)<2,'Footer moved');
      for(const action of [plan,record]){
        assert(await action.isVisible(),'Pinned action disappeared');
        assert(await action.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }),'Action is clipped or covered');
      }
    }
    await checkFooter();
    const up=await gesture();
    // Even the first small movement must keep the original controls.
    for (const distance of [15,106,215,132]) {
      const current=await up.move(-distance);
      assert(Math.abs(current.height-initial.height-distance)<3,'Follow the pointer in both directions');
      assert(Math.abs(current.y+current.height-initial.y-initial.height)<2,'Keep bottom anchored');
      assert.equal(await weather.count(),1,'The brand disappeared at the start of the drag');
      assert.deepEqual(await weather.boundingBox(),brand,'Keep the logo in place until the sheet covers it');
      await checkFooter();
    }
    await up.move(1-initial.y);
    const expanded=await up.end();
    assert(Math.abs(expanded.y)<1 && Math.abs(expanded.x)<1 && Math.abs(expanded.width-402)<1,'Fill the visible edges');
    assert(Math.abs(expanded.height-initial.y-initial.height-12)<2,'Cover the bottom margin up to the tabs');
    await checkFooter();
    assert(await panel.getByRole('button',{name:'Plan bicycle & car routes',exact:true}).isVisible());
    assert.equal(await weather.count(),0,'Covered controls leave the accessibility tree');
    const down=await gesture();
    await down.move(expanded.height-initial.height);
    assert(Math.abs((await down.end()).height-initial.height)<3);
    await checkFooter();
    await weather.click();
    await page.getByRole('dialog',{name:'Ride weather'}).getByRole('button',{name:'Close',exact:true}).click();
    await page.waitForTimeout(420);
    if(!touch){
      // Grab a moving sheet before it lands. The old completion must not win.
      const middle=await gesture();
      await middle.move(-175);
      await page.waitForTimeout(125);
      await middle.end(24);
      const reverse=await gesture();
      await reverse.move(350);
      await reverse.end();
      assert(Math.abs((await frame()).height-initial.height)<3,'Interrupted snap returned to an old target');
      await checkFooter();
    }
    await grip.press('Enter');
    await page.waitForTimeout(400);
    assert((await frame()).y<45);
    await page.setViewportSize({width:874,height:402});
    await page.waitForTimeout(450);
    const horizontal=await frame();
    assert(horizontal.x>0 && horizontal.y>0 && horizontal.width<438 && horizontal.height>270,'Landscape leaves the map visible');
    await page.setViewportSize({width:1366,height:840});
    await page.waitForTimeout(450);
    const side=await frame();
    assert(side.x>0 && side.x<36 && side.width<460 && side.height>600 && side.y>0,'Floating desktop panel');
    assert(await weather.isVisible() && (await weather.boundingBox()).y<side.y);
    assert(Number.parseFloat(await panel.evaluate(el=>getComputedStyle(el).borderTopLeftRadius))>16);
    const footerTop=(await page.getByTestId('explore-sheet-actions').boundingBox()).y;
    assert((await record.boundingBox()).y-footerTop>=10,'Space between scrolling content and buttons');
    if(output&&!touch)await page.screenshot({path:output+'/desktop-expanded.png'});
    // Test a wheel and a fine-grained stroke without holding a mouse button.
    // A pointer stays at its original position as the grip moves away.
    await grip.hover();
    await page.mouse.wheel(0,-80);
    await page.waitForTimeout(540);
    const wheeled=await frame();
    assert(wheeled.height<side.height-40,'A notch should lower the handle to the middle stop');
    await grip.hover();
    await page.mouse.wheel(80,0);
    await page.waitForTimeout(199);
    assert(Math.abs((await frame()).height-wheeled.height)<1,'A sideways stroke moved the panel');
    const held=await grip.evaluate(el=>el.dispatchEvent(new WheelEvent('wheel',{
      bubbles:true,cancelable:true,deltaY:-80,ctrlKey:true,
    })));
    assert(held,'Browser pinch and zoom must not be captured');
    await grip.hover();
    for(let i=0;i<7;i++)await page.mouse.wheel(0,3);
    await page.waitForTimeout(555);
    assert(Math.abs((await frame()).height-side.height)<1,'A two-finger scroll should raise the handle');
    await record.hover();
    await page.mouse.wheel(0,-120);
    await page.waitForTimeout(510);
    assert(Math.abs((await frame()).height-side.height)<1,'The footer captured a handle gesture');
    // Test the title, the non-overflowing body and the compact summary.
    // The title and summary are nowhere near the small grip.
    const title=panel.getByText('Your ride',{exact:true});
    const body=panel.getByTestId('explore-sheet-scroll');
    await title.hover({position:{x:12,y:10}});
    await page.mouse.wheel(0,-75);
    await page.waitForTimeout(540);
    assert(Math.abs((await frame()).height-wheeled.height)<1,'Title should lower the sheet');
    await body.hover();
    const overflow=await body.evaluate(el=>el.scrollHeight-el.clientHeight);
    if(overflow>1){
      // Compare visible movement with actual browser scrolled content.
      // The offset of a scrollbar goes the other way.
      const contentY=()=>body.evaluate(el=>el.firstElementChild.getBoundingClientRect().top);
      const before=await contentY();
      await page.mouse.wheel(0,overflow+50);
      await page.waitForTimeout(540);
      assert(await body.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<=1),'Body should scroll to its end');
      const movement=await contentY()-before;
      assert(movement<0 && Math.abs((await frame()).height-wheeled.height)<1,'Only the list should move');
      await page.mouse.wheel(0,75);
      await page.waitForTimeout(540);
      const raised=await frame();
      assert.equal(Math.sign(raised.y-wheeled.y),Math.sign(movement),'List and panel should move the same way');
      assert(Math.abs(raised.height-side.height)<1,'Fresh scroll at list end should raise the sheet');
      await title.hover({position:{x:12,y:10}});
      await page.mouse.wheel(0,-75);
      await page.waitForTimeout(540);
      await body.hover();
    }
    assert(await body.evaluate(el=>el.scrollTop<=1),'List must be at the top after fitting in full view');
    await page.mouse.wheel(0,-75);
    await page.waitForTimeout(540);
    assert((await frame()).height<wheeled.height-40,'Fresh scroll at the top should lower the sheet');
    await record.hover();
    await page.mouse.wheel(0,75);
    await page.waitForTimeout(540);
    assert(Math.abs((await frame()).height-wheeled.height)<1,'Compact summary should raise the sheet');
    await body.hover();
    if(overflow>1){
      await page.mouse.wheel(0,overflow+50);
      await page.waitForTimeout(540);
    }
    for(let i=0;i<6;i++)await page.mouse.wheel(0,3);
    await page.waitForTimeout(555);
    assert(Math.abs((await frame()).height-side.height)<1,'Two-finger scroll from body should raise the sheet');
    assert(await body.evaluate(el=>el.scrollHeight<=el.clientHeight+1),'Expected expanded body with room to spare');
    await body.hover();
    await page.mouse.wheel(0,-75);
    await page.waitForTimeout(540);
    assert(Math.abs((await frame()).height-wheeled.height)<1,'Body should lower the sheet when content fits');
    await grip.click();
    await page.waitForTimeout(450);
    assert(Math.abs((await frame()).height-side.height)<1);
    const lower=await gesture();
    const midway=await lower.move(92);
    assert(Math.abs(midway.width-side.width)<1 && Math.abs(midway.x-side.x)<1,'Desktop panel changed width while dragging');
    await lower.move(-10);
    await lower.end();
    assert(Math.abs((await frame()).height-side.height)<1);
    await page.setViewportSize({width:402,height:874});
    await page.waitForTimeout(450);
    await checkFooter();
    await button('Collapse ride controls').click();
    await button('Expand ride controls').waitFor();
    await plan.click();
    await button('Close planner').waitFor();
    await panel.getByRole('button',{name:'Plan bicycle & car routes'}).waitFor();
    const footer=panel.getByRole('button',{name:'Open external maps'});
    const before=await footer.boundingBox();
    const plannerGesture=await gesture();
    await plannerGesture.move(-61);
    const after=await footer.boundingBox();
    assert(before && after && Math.abs(before.y-after.y)<2,'Planner footer moved');
    await plannerGesture.end();
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(touch?'Touch and reduced motion passed':'Mouse and keyboard passed');
  }
} finally {
  await browser.close();
}

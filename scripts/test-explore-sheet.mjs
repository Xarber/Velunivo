// SPDX-License-Identifier: AGPL-3.0-only
// Against a loopback production export. No user cookies or device coordinates.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const {chromium}=createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE||import.meta.url)('playwright');
const origin=new URL(process.argv[2]||'http://127.0.0.1:8898');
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
    await page.goto(new URL('/?openApp=1',origin).href,{waitUntil:'domcontentloaded'});
    await button('Let’s ride').or(button('Skip tour')).first().click();
    const plan=panel.getByRole('button',{name:'Plan a ride',exact:true});
    await plan.waitFor();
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
        async end(){
          if(touch)await send('touchEnd');
          else await page.mouse.up();
          await page.waitForTimeout(400);
          return frame();
        },
      };
    }
    const initial=await frame();
    const up=await gesture();
    // The first event is already outside the sheet. No synthetic intermediate steps.
    for (const distance of [106,215,132]) {
      const current=await up.move(-distance);
      assert(Math.abs(current.height-initial.height-distance)<3,'Follow the pointer in both directions');
      assert(Math.abs(current.y+current.height-initial.y-initial.height)<2,'Keep bottom anchored');
    }
    await up.move(14-initial.y);
    const expanded=await up.end();
    assert(expanded.y<45);
    const down=await gesture();
    await down.move(expanded.height-initial.height);
    assert(Math.abs((await down.end()).height-initial.height)<3);
    await grip.press('Enter');
    await page.waitForTimeout(400);
    assert((await frame()).y<45);
    await button('Collapse ride controls').click();
    await plan.click();
    await button('Close planner').waitFor();
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(touch?'Touch and reduced motion passed':'Mouse and keyboard passed');
  }
} finally {
  await browser.close();
}

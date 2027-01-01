// SPDX-License-Identifier: AGPL-3.0-only
// Disposable browser, public Milan sample, no accounts or real ride history.
import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {checkPositionFixture} from './testing/position-fixture.mjs';
import {routeLink} from '../src/sharing/routeLinks';
import type {Route} from '../src/core/types';

const {chromium,webkit}=createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE||import.meta.url)('playwright');
const engine=process.env.VELUNIVO_BROWSER||'chromium';
assert(engine==='chromium'||engine==='webkit','Expected chromium or webkit');
const origin=new URL(process.argv[2]||'http://127.0.0.1:8898');
assert(['localhost','127.0.0.1','[::1]'].includes(origin.hostname));
const out=process.env.VELUNIVO_CHECK_DIR;
if(out)await mkdir(out,{recursive:true});
const sample:Route=JSON.parse(await readFile(new URL('screenshot-route.json',import.meta.url),'utf8'));
const link=new URL(routeLink(sample));
const viewport={width:1366,height:900};
const geolocation={latitude:45.464683,longitude:9.190111,accuracy:6};
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined});
const results:Record<string,{x:number;y:number;width:number;height:number}>={};
try{
  for(const recording of [false,true]){
    const ctx=await browser.newContext({viewport,geolocation,permissions:['geolocation'],locale:'en-US',
      serviceWorkers:'block',reducedMotion:recording?'reduce':'no-preference',colorScheme:recording?'light':'dark'});
    const page=await ctx.newPage();
    if(engine==='webkit')await checkPositionFixture(page,origin,geolocation);
    const errors:string[]=[];
    page.on('pageerror',(error:Error)=>errors.push(error.message));
    page.setDefaultTimeout(11000);
    const go=(url:string)=>page.goto(new URL(url,origin).href,{waitUntil:'domcontentloaded'});
    const box=page.locator('[data-testid="explore-sheet"]:visible').last();
    const grip=box.getByTestId('explore-sheet-grip');
    const action=(name:string|RegExp)=>box.getByRole('button',{name,exact:typeof name==='string'});
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    const settle=async()=>{
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(600);
    };
    const capture=async(name:string)=>{
      if(out)await page.screenshot({path:out+'/'+name+'.png'});
    };
    async function check(name:string,primary?:string|RegExp){
      await settle();
      const bounds=await box.boundingBox();
      const screen=page.viewportSize()!;
      assert(bounds&&bounds.x>=8&&bounds.y>=0&&bounds.y+bounds.height<=screen.height,name+' safe edges');
      assert(bounds.x+bounds.width<screen.width*.64,name+' should leave the map available');
      if(primary){
        const footer=await action(primary).boundingBox();
        assert(footer && footer.y>=bounds.y && footer.y+footer.height<=bounds.y+bounds.height+1,
          name+' primary action should be in the panel');
        if(primary==='Recording controls'){
          const finish=action('Finish recording');
          const area=await finish.boundingBox();
          assert(area && area.height>=43 && area.y>=bounds.y && area.y+area.height<=footer.y,
            name+' finish should remain in the header above recording controls');
          await finish.click({trial:true});
        }
        assert(await action(primary).evaluate((element:HTMLElement)=>{
          const r=element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }),name+' primary action should not be covered');
      }
      results[name]=bounds;
      await page.mouse.move(1,1);
      await capture(name);
      return bounds;
    }
    async function drag(y:number){
      const handle=await grip.boundingBox();
      assert(handle);
      await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
      await page.mouse.down();
      await page.mouse.move(handle.x+handle.width/2,y,{steps:24});
      await page.waitForTimeout(160);
      await page.mouse.up();
      await settle();
    }
    async function stops(name:string,primary?:string|RegExp){
      const base='desktop-'+name;
      await drag(viewport.height-8);
      const compact=await check(base+'-compact',primary);
      await drag(8);
      const full=await check(base+'-full',primary);
      await grip.click();
      const middle=await check(base+'-middle',primary);
      assert(compact.height+40<middle.height && middle.height+40<full.height,
        name+' expected three distinct stops '+JSON.stringify([compact.height,middle.height,full.height]));
      assert.equal(compact.width,full.width);
      assert(Math.abs(compact.y+compact.height-full.y-full.height)<2,'bottom edge moved');
      assert.equal(middle.x,full.x);
      for(const [delta,expected] of [[60,full.height],[-60,middle.height]]){
        // The entire header accepts the same gestures as the center grip.
        const handle=await grip.boundingBox();
        const frame=await box.boundingBox();
        assert(handle && frame && frame.x+36<handle.x);
        await page.mouse.move(frame.x+36,handle.y+handle.height/2);
        await page.mouse.wheel(0,delta);
        await settle();
        const after=await box.boundingBox();
        assert(after && Math.abs(after.height-expected)<2,name+' wheel outside the grip missed its stop');
      }
    }
    async function checkMapCredit(name:string){
      const speed=page.locator('[data-testid="ride-speeds"]:visible').last();
      const credit=page.locator('.velunivo-map:not(.velunivo-preview) summary.maplibregl-ctrl-attrib-button:visible').last();
      await credit.waitFor();
      const sign=await speed.boundingBox(),button=await credit.boundingBox();
      assert(sign && button && (button.y>=sign.y+sign.height+8 || button.x+button.width<=sign.x-8),
        name+' map credit intersects the speed display');
      await credit.click();
      const attribution=page.locator('.velunivo-map:not(.velunivo-preview) .maplibregl-ctrl-attrib-inner:visible').last();
      await attribution.waitFor({timeout:3000});
      const content=await attribution.boundingBox(),panel=await box.boundingBox();
      assert(content && panel && content.x>=panel.x+panel.width && content.y+content.height<=page.viewportSize()!.height,
        name+' open credit needs clear map space');
      await credit.click();
      await attribution.waitFor({state:'hidden',timeout:3000});
    }
    // A window-sized gesture surface can leave the map visible but consume
    // every pointer event. Exercise both gestures on the same small screen.
    async function panBesidePanel(kind:'recording'|'navigation'){
      const active=kind==='recording'?'Recording controls':'Ride controls';
      const {width,height}=page.viewportSize()!;
      await drag(height-8);
      const compact=await check('landscape-'+kind+'-resting',active);
      if(kind==='navigation'){
        const turn=await button('Show upcoming directions').boundingBox();
        assert(turn && turn.y+turn.height<=compact.y,'Next turn must clear the resting trip panel');
        await button('Show upcoming directions').click({trial:true});
      }
      await drag(8);
      const full=await check('landscape-'+kind+'-pan',active);
      assert(compact && full.height>compact.height+20,'Panel should expand before panning');
      await checkMapCredit(kind);
      const right=full.x+full.width;
      const x=right+(width-right)*.35,y=height*.53;
      assert(await page.evaluate(([px,py]:number[])=>Boolean(
        document.elementFromPoint(px,py)?.closest('.velunivo-map'),
      ),[x,y]),kind+' map should receive input');
      await page.mouse.move(x,y);
      await page.mouse.down();
      // Fling and tap immediately. The inertia from a released pointer
      // used to disable Follow again on the very next animation frame.
      await page.mouse.move(x+80,y-8,{steps:5});
      await page.mouse.up();
      const follow=button('Follow current location');
      await follow.click({timeout:4000});
      await follow.waitFor({state:'hidden',timeout:4000});
      await settle();
      assert(!await follow.isVisible(),kind+' should keep following after the old drag finishes');
      const after=await box.boundingBox();
      assert(after && Math.abs(after.y-full.y)<2 && Math.abs(after.height-full.height)<2,
        kind+' panning and recentering should leave the controls open');
    }
    try{
      await go('/?openApp=1');
      await button('Skip tour').or(button('Let’s ride')).first().click();
      await action('Record trip').waitFor();
      await page.waitForTimeout(2300);
      if(recording){
        await action('Record trip').click();
        await action('Start recording').waitFor();
        await settle();
        await stops('setup','Start recording');
        await drag(viewport.height-8);
        await ctx.setGeolocation(geolocation);
        await action('Start recording').click();
        await action('Recording controls').waitFor();
        await check('desktop-recording-start','Recording controls');
        await stops('recording','Recording controls');
        for(const [width,height] of [[844,390],[568,320],[480,320]]){
          await page.setViewportSize({width,height});
          await check('landscape-recording-'+width,'Recording controls');
          await action('Collapse recording controls').click();
          await check('landscape-recording-compact-'+width,'Recording controls');
          await action('Recording controls').click();
          await settle();
          if(width===568)await panBesidePanel('recording');
        }
        await page.setViewportSize({width:390,height:844});
        await settle();
        await drag(8);
        const portrait=await box.boundingBox();
        assert(portrait&&portrait.x<1&&portrait.y<1&&portrait.height>=843,'portrait can fill the window');
        await capture('portrait-recording-full');
      }else{
        await stops('home','Record trip');
        await action(/^Plan (a ride|bicycle & car routes)$/).click();
        await action('Close planner').waitFor();
        await settle();
        await stops('planner','Close planner');
        await go(link.pathname+link.search+link.hash);
        await button('Use shared route').click();
        await action('Start ride').waitFor();
        await page.waitForTimeout(1800);
        await stops('route','Start ride');
        await ctx.setGeolocation(geolocation);
        await action('Start ride').click();
        await action('Ride controls').waitFor();
        await page.waitForTimeout(1900);
        await stops('navigation','Ride controls');
        for(const [width,height] of [[896,414],[667,375],[568,320]]){
          await page.setViewportSize({width,height});
          await check('landscape-navigation-'+width,'Ride controls');
          if(width===568)await panBesidePanel('navigation');
        }
      }
      assert.deepEqual(errors,[]);
    }catch(error){
      await capture('failure');
      console.error(page.url().split('#')[0],errors,await page.locator('body').innerText().then((s:string)=>s.slice(0,460)));
      throw error;
    }finally{
      if(out)await writeFile(out+'/positions.json',JSON.stringify(results,null,2));
      await ctx.close();
    }
  }
  console.log('Checked desktop, landscape and portrait panels:',Object.keys(results).length,'positions.');
}finally{
  await browser.close();
}

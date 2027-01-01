// SPDX-License-Identifier: AGPL-3.0-only
// Run with node --import tsx against a temporary web export, never a user session.
import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {routeLink} from '../src/sharing/routeLinks';
import type {Route} from '../src/core/types';

const {chromium}=createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE||import.meta.url)('playwright');
const origin=new URL(process.argv[2]||'http://127.0.0.1:8898');
assert(['localhost','127.0.0.1','[::1]'].includes(origin.hostname));
const capture=process.env.VELUNIVO_CHECK_DIR;
const path:Route={
  id:'fixture',kind:'bike',source:'valhalla',name:'Demo',details:{},warnings:[],
  startLabel:'Duomo',endLabel:'Parco Sempione',
  coordinates:[[9.190111,45.464683],[9.186169,45.464978],[9.1843,45.4662],[9.1804,45.4664],[9.183,45.474]],
  steps:[{text:'Carry the original turn',index:1,sign:2,distance:700},
    {text:'Finish the shared track',index:4,sign:4,distance:0}],
  waypoints:[{label:'Shared stop',coordinate:[9.1804,45.4664]}],
};
const link=new URL(routeLink(path));
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined});
try{
  const ctx=await browser.newContext({
    viewport:{width:360,height:800},locale:'en-US',serviceWorkers:'block',
    geolocation:{latitude:45.464683,longitude:9.190111,accuracy:4},permissions:['geolocation'],
  });
  const page=await ctx.newPage();
  const errors:string[]=[], searches:string[]=[];
  page.on('pageerror',(error:Error)=>errors.push(error.message));
  page.on('request',(request:{url():string})=>assert(!request.url().includes(link.hash.slice(1))));
  page.setDefaultTimeout(11000);
  await page.route(/\/(?:route|trace_attributes|sources_to_targets)(?:\?|$)/, (r:any)=>{
    const target=new URL(r.request().url());
    if(target.origin===origin.origin && target.pathname==='/share/route')return r.continue();
    searches.push(target.pathname);
    return r.abort();
  });
  async function shot(name:string) {
    if(!capture)return;
    await mkdir(capture,{recursive:true});
    await page.screenshot({path:capture+'/'+name+'.png'});
  }
  const go=(relative:string)=>page.goto(new URL(relative,origin).href,{waitUntil:'domcontentloaded'});
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  try {
    await go('/?openApp=1');
    await button('Skip tour').or(button('Let’s ride')).first().click();
    await button('Skip tour').or(button('Let’s ride')).first().waitFor({state:'hidden'});
    await page.getByTestId('explore-sheet').getByRole('button',{name:'Plan a ride',exact:true}).waitFor();
    // Let the first-launch acknowledgement reach the disposable IndexedDB
    // before tearing down the entire document with a direct URL.
    await page.waitForTimeout(500);
    // Test the viewer before connecting. A screenshot fixture must never
    // join a real peer session or disclose the visitor's location.
    await go('/share/trip?pin=LandscapeTestPanel12');
    const viewer=button('View shared trip');
    await viewer.waitFor();
    for (const [width,height] of [[568,320],[844,390],[390,844]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(400);
      await viewer.scrollIntoViewIfNeeded();
      const bounds=await viewer.boundingBox();
      assert(bounds && bounds.y>=0 && bounds.y+bounds.height<=height+1);
      if(width>height)assert(bounds.x+bounds.width<width*.64,'Leave the route visible on the right');
      await viewer.click({trial:true});
      await shot('shared-viewer-'+width);
    }
    await button('Close shared trip').click();
    await page.getByTestId('explore-sheet').waitFor();
    await page.setViewportSize({width:360,height:800});
    await go('/share/route?from=Duomo&to=Park&start=9.19,45.46&end=9.182,45.47');
    await button('Plan on this device').waitFor();
    await page.getByText('This older link',{exact:false}).waitFor();
    await go(link.pathname+link.search+link.hash.slice(0,-6));
    await page.getByText('This route link is incomplete',{exact:false}).waitFor();
    assert.equal(await button('Plan on this device').count(),0);
    await go(link.pathname+link.search+link.hash);
    // Hash-only navigations are asynchronous. Reload the resolved screen
    // after the router has handled the transition from a damaged track.
    await button('Use shared route').waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await button('Use shared route').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(1100);
    await shot('shared-track');
    await button('Use shared route').click();
    await button('Start ride').waitFor();
    assert.equal(await button('Exploration route').count(),0);
    const directions=button('Turn-by-turn directions');
    const sheet=page.getByTestId('explore-sheet');
    const vehicle=sheet.getByRole('button',{name:/Choose ride vehicle/i});
    const group=sheet.getByText('Group riding',{exact:true});
    await directions.waitFor();
    assert.equal(await directions.getAttribute('aria-expanded'),'false');
    const rows=[sheet.getByText('Track only',{exact:true}),directions,vehicle,group];
    const positions=await Promise.all(rows.map(row=>row.evaluate((element:Element)=>element.getBoundingClientRect().top)));
    assert(positions.every((top,i)=>!i||top>positions[i-1]),
      'Details, directions, vehicle and group should appear in that order. Got '+positions.join(', '));
    await directions.click();
    await page.getByText('Carry the original turn').waitFor();
    assert.equal(await directions.getAttribute('aria-expanded'),'true');
    await shot('track-preview');
    await button('Start ride').click();
    await button('Ride controls').click();
    const quiet=page.getByRole('radio',{name:'Quiet',exact:true});
    await quiet.click();
    assert.equal(await quiet.getAttribute('aria-checked'),'true');
    for(const width of [360,320,568,800]){
      await page.setViewportSize({width,height:width===568?320:width>600?360:800});
      await page.waitForTimeout(500);
      await quiet.scrollIntoViewIfNeeded();
      for(const name of ['Loud','Quiet','Off']){
        const box=await page.getByRole('radio',{name,exact:true}).boundingBox();
        assert(box && box.width>=44 && box.height>=44 && box.height<=60,name+' should fit on a single line');
      }
      const actions=await page.getByTestId('explore-sheet-actions').boundingBox();
      const bounds=await page.getByTestId('explore-sheet').boundingBox();
      assert(actions&&bounds);
      const gap=bounds.y+bounds.height-actions.y-actions.height;
      assert(gap>=-1&&gap<=13,'sticky controls should fill the viewport with at most the 12px edge inset, saw '+gap);
      if(width>=568){
        const speeds=await page.getByTestId('ride-speeds').boundingBox();
        assert(speeds&&speeds.x>bounds.x+bounds.width,'speed and limit should both be on the map');
        assert(bounds.x+bounds.width<width*.62,'the map needs a usable area even at the full stop');
        assert(await page.evaluate(()=>!document.elementFromPoint(innerWidth*.80,innerHeight*.53)
          ?.closest('[data-testid="explore-sheet"]')),'touches on the map should reach the map');
      }
      await shot('ride-controls-'+width);
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(searches,[]);
    console.log('Legacy fallback, damaged link, shared turns, zero routing requests, pinned controls and volume passed.');
  }catch(err){
    await shot('failure');
    console.error(await page.locator('body').innerText(),errors,searches);
    throw err;
  }
}finally{
  await browser.close();
}

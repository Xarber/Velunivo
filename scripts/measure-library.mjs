// SPDX-License-Identifier: AGPL-3.0-only
// Run against an existing export in a new, unsigned guest profile. No BLE or account data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {seedGuestHistory} from './qa/guest-history.mjs';

const {chromium} = createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE || import.meta.url)('playwright');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8082').origin;
const output = process.env.VELUNIVO_CHECK_DIR;
const count = Number(process.env.RIDES || 305);
const width = Number(process.env.WIDTH || 390);
const height = Number(process.env.HEIGHT || 844);
const repetitions = Number(process.env.TRIALS || 1);
const observeOnly = process.env.BASELINE === '1';
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined, headless: true,
  args: ['--disable-background-networking', '--disk-cache-size=8192000'],
});

async function run(iteration) {
  const context = await browser.newContext({
    locale: 'en-US', timezoneId: 'Europe/Rome', viewport: {width,height},
    colorScheme: process.env.DARK === '1' ? 'dark' : 'light',
    reducedMotion: process.env.REDUCE === '1' ? 'reduce' : 'no-preference',
    permissions: ['geolocation'], geolocation: {latitude:45.4642,longitude:9.19,accuracy:7},
    serviceWorkers:'block',
  });
  const errors = [];
  const page = await context.newPage();
  const button = name => page.getByRole('button',{name,exact:true});
  const firstTrip = button('Ride analytics').first();
  const clock = () => page.evaluate(() => performance.now());
  const captures = [];
  async function measure(name, action) {
    const start = await clock();
    await action();
    const elapsed = Math.round(await clock() - start);
    // Let viewability, layout and the next paint settle before counting resident previews.
    await page.waitForTimeout(420);
    const record = await page.evaluate(() => ({
      ...window.libraryTrial,
      visibleMaps: document.querySelectorAll('.velunivo-preview canvas').length,
      cards: document.querySelectorAll('[aria-label^="Details · "]').length,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    }));
    assert.equal(record.overflow,false, name+' viewport overflow');
    const result = {iteration, name, elapsed, ...record};
    captures.push(result);
    console.log(JSON.stringify(result));
    if (output && iteration === 1) await page.screenshot({path:join(output,name+'.png')});
    return record;
  }
  try {
    page.setDefaultTimeout(16000);
    page.on('pageerror',e=>errors.push(e.name));
    await seedGuestHistory(page, origin, count);
    await page.addInitScript(() => {
      const stats = window.libraryTrial = {samples:0,summaries:0,webgl:0,longTasks:0,peakTask:0};
      const read = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function(key) {
        if(typeof key==='string' && key.startsWith('ride-summary-v1:')) stats.summaries++;
        if(typeof key==='string' && key.startsWith('ride-samples-v1:')) stats.samples++;
        return read.apply(this,arguments);
      };
      const handles = new WeakSet();
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(name) {
        const gl = get.apply(this,arguments);
        if(gl && name.startsWith('webgl') && !handles.has(gl)) {
          handles.add(gl);
          stats.webgl++;
        }
        return gl;
      };
      new PerformanceObserver(list=>{
        for(const entry of list.getEntries()){
          stats.longTasks++;
          stats.peakTask=Math.max(stats.peakTask,Math.round(entry.duration));
        }
      }).observe({type:'longtask',buffered:true});
    });
    await page.goto(origin+'/?openApp=1',{waitUntil:'domcontentloaded',timeout:45000});
    await button('Skip tour').click();
    await button('Record trip').waitFor();
    await page.waitForFunction(()=>window.libraryTrial.summaries>0);
    const initial=await measure('home',()=>page.locator('.velunivo-map canvas').first().waitFor());
    const heading=page.getByRole('button',{name:/^Recorded Rides/}).first();
    const library=await measure('library',async()=>{
      await page.getByText('Library',{exact:true}).last().click();
      await heading.waitFor();
      await page.getByRole('button',{name:/Replay$/}).first().waitFor();
    });
    const rides=await measure('rides',async()=>{
      await heading.click();
      await firstTrip.waitFor();
    });
    const overview=await measure('report',async()=>{
      await firstTrip.click();
      await page.getByRole('radio',{name:'Overview',exact:true}).waitFor();
    });
    const back=await measure('return',async()=>{
      await button('Back').first().click();
      await firstTrip.waitFor();
    });
    await measure('scroll',async()=>{
      await firstTrip.evaluate(el=>{
        let view=el.parentElement;
        while(view && !/(scroll|auto)/.test(getComputedStyle(view).overflowY))view=view.parentElement;
        if(!view||view.scrollHeight<=view.clientHeight) throw new Error('No scrollable collection');
        view.scrollTop=Math.min(4400,view.scrollHeight-view.clientHeight);
      });
      await page.waitForFunction(()=>Array.from(document.querySelectorAll('[aria-label^="Details · "]'))
        .some(el=>{const box=el.getBoundingClientRect();return box.top>=0 && box.bottom<=innerHeight;}));
    });
    await measure('away',async()=>{
      await page.getByText('Settings',{exact:true}).last().click();
      await page.getByPlaceholder('Search settings').waitFor();
    });
    assert.deepEqual(errors,[]);
    if(!observeOnly) {
      assert.equal(library.summaries,initial.summaries,'Library reused the complete history');
      assert.equal(rides.summaries,initial.summaries,'Recorded Rides reused the complete history');
      assert.equal(overview.summaries,initial.summaries,'Analytics avoided another full summary read');
      assert.equal(back.summaries,initial.summaries,'Returning kept the same history');
      assert.equal(captures.at(-1).visibleMaps,0,'No preview remains on the Settings tab');
    }
  } catch(error) {
    if(output) await page.screenshot({path:join(output,'failure.png')}).catch(()=>{});
    throw error;
  } finally {await context.close();}
}
try {
  assert.ok(Number.isInteger(count)&&count>=15&&count<=550);
  assert.ok(Number.isInteger(repetitions)&&repetitions>=1&&repetitions<=10);
  if(output) await mkdir(output,{recursive:true});
  for(let i=1;i<=repetitions;i++) await run(i);
} finally {await browser.close();}

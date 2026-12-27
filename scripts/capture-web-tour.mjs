// SPDX-License-Identifier: AGPL-3.0-only
// Capture only an existing web export. Never borrow cookies or data from a personal profile.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const require=createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE||import.meta.url);
const {chromium}=require('playwright');
const [base,revision,output]=process.argv.slice(2);
if(!base||!output||!/^[a-f0-9]{40}$/.test(revision))throw Error('Provide the existing origin, exact Git revision and a separate review directory.');
const origin=new URL(base);
if(origin.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('Use HTTPS or loopback.');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true,
  args:['--disable-background-networking','--disk-cache-size=8192000']});
try {
  const sources=[];
  for(const [size,width,height] of [['mobile',402,874],['desktop',1194,834]]){
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,
      locale:'en-US',timezoneId:'Europe/Rome',colorScheme:'light',serviceWorkers:'block',
      isMobile:size==='mobile',hasTouch:size==='mobile',
      geolocation:{latitude:45.4642,longitude:9.19,accuracy:6},permissions:['geolocation']});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    // The sample switch affects presentation only. This is a new, ephemeral browser profile.
    await page.addInitScript(()=>{
      localStorage.setItem('navigation-v1',JSON.stringify({developerMode:true}));
      localStorage.setItem('developer-sample-data','true');
    });
    const main=page.waitForResponse(r=>r.url().startsWith(locationFor(origin))&&/\/index-[a-f0-9]+\.js$/.test(r.url())&&r.ok());
    await page.goto(new URL('/?openApp=1',origin).href,{waitUntil:'domcontentloaded',timeout:45000});
    const entry=await main;
    assert.ok((await entry.body()).includes(Buffer.from(revision)),'Unexpected web version');
    const button=name=>page.getByRole('button',{name,exact:true});
    await button('Skip tour').click();
    await page.getByText('Live location',{exact:true}).first().waitFor();
    await page.locator('.maplibregl-marker').first().waitFor();
    const capture=async (screen,delay)=>{
      await page.mouse.move(0,0);
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(delay);
      assert.deepEqual(errors,[]);
      const filename='web-'+size+'-'+screen+'.png';
      await page.screenshot({path:join(output,filename),animations:'disabled'});
      sources.push({filename,width,height,entry:new URL(entry.url()).pathname});
      console.log(filename,width,height);
    };
    await capture('explore',2600);
    for(const tab of ['Vehicles','Library','Settings']){
      await page.getByText(tab,{exact:true}).last().click();
      if(tab==='Vehicles')await button('Add vehicle').waitFor();
      if(tab==='Library')await page.getByText('An evening together',{exact:true}).first().waitFor();
      if(tab==='Settings'){
        await page.getByPlaceholder('Search settings').waitFor();
        await page.getByText('Sign in with X-Center ID',{exact:true}).first().waitFor();
      }
      await capture(tab.toLowerCase(),tab==='Library'?3200:900);
    }
    await context.close();
  }
  await writeFile(join(output,'captures.json'),JSON.stringify({
    platform:'web',browser:browser.version(),at:new Date().toISOString(),revision,sources},null,2)+'\n');
} finally {await browser.close();}
function locationFor(url){return new URL('/_expo/static/js/web/',url).href;}

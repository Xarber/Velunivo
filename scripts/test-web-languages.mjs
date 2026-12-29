// SPDX-License-Identifier: AGPL-3.0-only
// Test an existing production export in disposable browser profiles only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

const {chromium}=createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE||import.meta.url)('playwright');
const origin=new URL(process.argv[2]||'http://127.0.0.1:8082').origin;
const output=process.env.VELUNIVO_CHECK_DIR;
const localeCode=['system','en','it','es','fr','de','pt'];
const languageFile=/\/(it|es|fr|de|pt)(?:\.json)?-[\da-f]+\.js$/;
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true,
  args:['--disable-background-networking']});
if(output)await mkdir(output,{recursive:true});

async function scenario(offline){
  const context=await browser.newContext({locale:'en-US',viewport:{width:375,height:812},
    permissions:[],serviceWorkers:offline?'allow':'block'});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.name));
  page.setDefaultTimeout(17500);
  const loaded=[];
  page.on('response',response=>{
    const code=response.url().match(languageFile)?.[1];
    if(code&&response.ok())loaded.push(code);
  });
  const button=(name)=>page.getByRole('button',{name,exact:true});
  const group=page.getByRole('radiogroup').filter({has:page.getByRole('radio',{name:'Italiano',exact:true})}).first();
  const pick=code=>group.getByRole('radio').nth(localeCode.indexOf(code)).click();
  const chosen=async code=>{
    await page.waitForFunction(value=>document.documentElement.lang===value,code);
    await group.waitFor();
    assert.equal(await group.getByRole('radio').nth(localeCode.indexOf(code)).getAttribute('aria-checked'),'true');
  };
  try{
    await page.goto(origin+'/?openApp=1',{waitUntil:'domcontentloaded'});
    await button('Skip tour').click();
    await button('Record trip').waitFor();
    await page.getByText('Settings',{exact:true}).last().click();
    await button('General Language, units and Sharing E-Scooter visibility').click();
    await group.waitFor();
    assert.deepEqual(loaded,[],'English must not import secondary language chunks');
    if(offline){
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:35000});
      await context.setOffline(true);
      for(const code of ['de','es','fr','pt','it']){
        await pick(code);
        await chosen(code);
        assert.equal(await page.getByText('App language',{exact:true}).count(),0);
      }
      await page.getByText('Lingua dell’app',{exact:true}).waitFor();
      await page.reload({waitUntil:'domcontentloaded'});
      await chosen('it');
      await page.getByText('Lingua dell’app',{exact:true}).waitFor();
      if(output)await page.screenshot({path:join(output,'italian-offline.png')});
      await context.setOffline(false);
    }else{
      let release,seen;
      const gate=new Promise(resolve=>{release=resolve;});
      const requested=new Promise(resolve=>{seen=resolve;});
      await page.route(/\/fr(?:\.json)?-[\da-f]+\.js$/,async route=>{
        seen();
        await gate;
        await route.continue();
      });
      await pick('fr');
      await Promise.race([requested,page.waitForTimeout(5000).then(()=>{throw Error('Missing French request');})]);
      await pick('it');
      await chosen('it');
      const completion=page.waitForResponse(/\/fr(?:\.json)?-[\da-f]+\.js$/);
      release();
      await completion;
      await page.waitForTimeout(150);
      await chosen('it');
      await pick('en');
      await chosen('en');
      await page.route(/\/de(?:\.json)?-[\da-f]+\.js$/,route=>route.abort('failed'),{times:1});
      await pick('de');
      await page.getByText('Language unavailable. Tap the language to retry.',{exact:true}).waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'),'en');
      await pick('de');
      await chosen('de');
      await page.reload({waitUntil:'domcontentloaded'});
      await chosen('de');
    }
    assert.deepEqual(errors,[]);
    console.log(offline?'Five offline switches and offline reload':'Late reply, missing asset, retry and reload','passed',loaded);
  }catch(error){
    if(output)await page.screenshot({path:join(output,offline?'offline-failed.png':'transfer-failed.png')}).catch(()=>{});
    console.log('Page',new URL(page.url()).pathname,'attempted languages',loaded,'errors',errors);
    throw error;
  }finally{await context.close();}
}
try{await scenario(false);await scenario(true);}finally{await browser.close();}

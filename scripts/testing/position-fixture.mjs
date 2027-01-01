// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';

/** Called in a disposable Playwright WebKit context before visiting Velunivo. */
export async function checkPositionFixture(page,origin,geolocation){
  const ctx=page.context();
  // Check the injected fixture in a blank document before opening the app.
  // Playwright 1.65.1 passes Date.now() to a seconds-based WebKit API.
  // Never replace a stale time with the current time or modify app code.
  const probe=new URL('/__velunivo_position_test',origin).href;
  await page.route(probe,(request)=>
    request.fulfill({body:'<!doctype html>',contentType:'text/html'}));
  await page.goto(probe);
  await ctx.setGeolocation(geolocation);
  const [stamp,now]=await page.evaluate(()=>new Promise((resolve,reject)=>{
    navigator.geolocation.getCurrentPosition(p=>resolve([p.timestamp,Date.now()]),reject,{timeout:5000});
  }));
  if(Math.abs(stamp/1000-now)<5000){
    console.log('Correcting Playwright WebKit fixture microseconds to milliseconds for this disposable context');
    await ctx.addInitScript(()=>{
      const proto=GeolocationPosition.prototype;
      const original=Object.getOwnPropertyDescriptor(proto,'timestamp');
      Object.defineProperty(proto,'timestamp',{...original,get(){
        const value=original.get.call(this);
        return value>=1e15?value/1000:value;
      }});
    });
  }else assert(Math.abs(stamp-now)<5000,'Unexpected geolocation fixture timestamp');
  await page.unroute(probe);
}

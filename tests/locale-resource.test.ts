// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localeResource,type Messages} from '../src/i18n/localeResource';
import * as native from '../src/i18n/sources';

function all(loader:()=>Promise<Messages>){
  return {it:loader,es:loader,de:loader,pt:loader,fr:loader};
}
const words={title:'Viaggio'};
test('a language has one synchronous native catalog and an identical on-demand web file',async()=>{
  const browser=await import('../src/i18n/sources.web');
  for(const locale of ['it','es','de','pt','fr'] as const){
    assert.ok(native.available(locale));
    assert.equal(native.prepare(locale),undefined);
    assert.equal(browser.available(locale),false);
    assert.equal(browser.source(locale),undefined);
    await browser.prepare(locale);
    assert.ok(browser.available(locale));
    assert.deepEqual(browser.source(locale),native.source(locale));
    assert.equal(browser.prepare(locale),undefined);
  }
});
test('concurrent loads share the same request, without replacing an available catalog',async()=>{
  let requests=0;
  const loader=localeResource(all(async()=>{requests++;return words;}));
  const first=loader.prepare('it');
  assert.equal(first,loader.prepare('it'));
  await first;
  assert.equal(requests,1);
  assert.equal(loader.source('it'),words);
  assert.equal(loader.available('es'),false);
  assert.equal(loader.prepare('it'),undefined);
});
test('invalid, failed or stalled transfers allow retry, ignoring late replies',async()=>{
  let late!:(value:Messages)=>void;
  const queue=[
    ()=>Promise.reject(new Error('offline')),
    ...[undefined,{},['bad'],{wrong:6}].map(m=>()=>Promise.resolve(m as unknown as Messages)),
    ()=>new Promise<Messages>(resolve=>{late=resolve;}),
    async()=>words,
  ];
  const loader=localeResource(all(()=>queue.shift()!()),20);
  while(queue.length>1){
    await assert.rejects(loader.prepare('it')!);
    assert.equal(loader.available('it'),false);
  }
  await loader.prepare('it');
  late({title:'No'});
  await Promise.resolve();
  assert.equal(loader.source('it'),words);
});

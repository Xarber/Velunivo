// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {acknowledgeIntroduction, readStartupData} from '../src/services/introPersistence.web';
import * as native from '../src/services/introPersistence';
import * as startup from '../src/core/startupData';
import {acknowledgeIntroduction as original, releaseKey, welcomeKey} from '../src/core/firstRun';

function install() {
  const rows = new Map<string,string>([[welcomeKey, 'pending'], [releaseKey, '["2.12.0"]']]);
  const storage = {
    multiGet: async (keys: readonly string[]) => keys.map(k => [k, rows.get(k) ?? null] as const),
    getItem: async (key: string) => rows.get(key) ?? null,
    multiSet: async (values: [string, string][]) => {
      for (const [k,v] of values) rows.set(k,v);
    },
  };
  const tab = new Map<string,string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem: (key:string) => tab.get(key) ?? null,
    setItem: (key:string,value:string) => tab.set(key,value),
    removeItem: (key:string) => tab.delete(key),
  }});
  const restore = () => {
    if (previous) Object.defineProperty(globalThis,'sessionStorage',previous);
    else Reflect.deleteProperty(globalThis,'sessionStorage');
  };
  const interrupted = {...storage,getItem:async () => { throw new Error('left page'); }};
  return {storage,tab,rows,restore,interrupted};
}

test('native keeps the original startup and dismissal functions', () => {
  assert.equal(native.readStartupData,startup.readStartupData);
  assert.equal(native.acknowledgeIntroduction,original);
});

test('only an explicit dismissal survives a page change during the previous read', async t => {
  const {tab,storage,interrupted,rows,restore} = install();
  t.after(restore);
  assert.equal((await readStartupData(storage)).launch.welcomed,false);
  await assert.rejects(acknowledgeIntroduction(interrupted,'welcome','2.12.1'));
  assert.equal(tab.size,1);
  const result = await readStartupData(storage);
  assert.equal(result.launch.welcomed,true);
  assert.deepEqual(result.launch.seen,['2.12.0','2.12.1']);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(tab.size,0);
  assert.equal(rows.get(welcomeKey),'true');
  assert.equal(rows.get(releaseKey),'["2.12.0","2.12.1"]');
});

test('news alone does not dismiss the tour and a failed recovery does not strand a link', async t => {
  const {storage,interrupted,tab,rows,restore} = install();
  t.after(restore);
  await assert.rejects(acknowledgeIntroduction(interrupted,'news','2.12.1'));
  const {launch} = await readStartupData(interrupted);
  assert.equal(launch.welcomed,false);
  assert.deepEqual(launch.seen,['2.12.0','2.12.1']);
  assert.equal(tab.size,1);
  rows.clear();
  assert.equal((await readStartupData(storage)).markWelcomePending,true);
  assert.equal(tab.size,0);
});

test('do not recover expired or damaged receipts, and remove completed receipts', async t => {
  const {storage,interrupted,tab,restore} = install();
  t.after(restore);
  await assert.rejects(acknowledgeIntroduction(interrupted,'welcome','2.12.1'));
  const [key] = tab.keys();
  for (const raw of ['{',JSON.stringify({kind:'welcome',version:'2.12.1',at:Date.now()-121000})]) {
    tab.set(key,raw);
    assert.equal((await readStartupData(storage)).launch.welcomed,false);
    assert.equal(tab.size,0);
  }
  await acknowledgeIntroduction(storage,'welcome','2.12.1');
  assert.equal(tab.size,0);
  await assert.rejects(acknowledgeIntroduction(interrupted,'welcome','2.12.1'));
  assert.equal((await readStartupData(storage)).launch.welcomed,true);
  assert.equal(tab.size,0);
});

test('blocked tab storage still permits normal IndexedDB persistence', async t => {
  const {storage,restore} = install();
  t.after(restore);
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,get(){throw new Error('private');}});
  await acknowledgeIntroduction(storage,'welcome','2.12.1');
  assert.deepEqual((await readStartupData(storage)).launch.seen,['2.12.0','2.12.1']);
});

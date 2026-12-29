// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSettingsSearch,searchSettings} from '../src/core/settingsSearch';
import {settingsGroups} from '../src/core/settingsGroups';
import {languages,t} from '../src/i18n/core';

test('settings index is deferred and reused while editing a search',()=>{
  let reads=0;
  const search=createSettingsSearch(s=>{reads++;return s;});
  assert.deepEqual(search('  '),[]);
  assert.equal(reads,0);
  assert.equal(search('bluetooth')[0].id,'bluetooth');
  const once=reads;
  assert.ok(once>30);
  for(let n=0;n<100;n++){
    for(const text of ['b','ba','bat','batt','battery'])assert.ok(search(text).length);
  }
  assert.equal(reads,once);
});

test('settings sections and detailed options stay discoverable in every language',()=>{
  for(const lang of languages){
    const tr=(s:string)=>t(s,lang);
    const search=createSettingsSearch(tr,false);
    for(const group of settingsGroups)assert.equal(search(tr(group.title))[0]?.section,group.id,lang+': '+group.title);
    assert.equal(search('plugin').length,0);
    assert.equal(search('dual')[0].anchor,'preferredSpeed');
    assert.equal(search('xcenter sync')[0].section,'xcenter-id');
    assert.equal(search('ultima batteria')[0].anchor,'battery');
    assert.equal(search('last charge')[0].section,'recording');
    assert.equal(search('background gps')[0].anchor,'backgroundNavigation');
    assert.ok(search('  VÉLÓCITA   ').some(s=>s.anchor==='preferredSpeed'));
    if(lang==='it')assert.equal(search('velocità')[0].id,'ble-speed');
    assert.equal(search(tr('App language'))[0].anchor,'language');
    assert.equal(search('nothing could match this phrase').length,0);
    assert.ok(search('a').length<=18);
    if(lang!=='en'){
      assert.ok(!tr('Search settings').toLowerCase().includes('settings'));
      assert.notEqual(tr('Clear search'),'Clear search');
    }
  }
  assert.equal(searchSettings('extension',s=>s)[0].section,'plugins');
});

test('proximity shortcuts expose supported controls without opening the Bluetooth dashboard',()=>{
  for(const lang of languages){
    const tr=(s:string)=>t(s,lang);
    const find=createSettingsSearch(tr,false);
    assert.equal(find('Airlock')[0].anchor,'airlock');
    assert.equal(find(tr('Trusted places'))[0].anchor,'trusted');
    assert.equal(find('sblocco vicinanza')[0].section,'proximity');
    const web=createSettingsSearch(tr,false,false);
    assert.deepEqual(web('Airlock'),[]);
    assert.equal(web(tr('Trusted places'))[0].anchor,'trusted');
  }
});

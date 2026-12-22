import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldShowWebLanding,validWebEntryMessage,OPEN_WEB_APP,WEB_ENTRY_KEY,webEntryTarget,recoverWebEntry} from '../src/core/webEntry';
import {legacyStorageEntries,readPreviousWebEntry} from '../src/services/webAsyncStorage';
test('only first-time ordinary root visits show the landing page',()=>{assert.equal(shouldShowWebLanding('/','',false),true);assert.equal(shouldShowWebLanding('/','',true),false);assert.equal(shouldShowWebLanding('/','?source=pwa',false),true);assert.equal(shouldShowWebLanding('/','?utm_source=share',false),true);assert.equal(shouldShowWebLanding('/','?landing=1',true),true);assert.equal(shouldShowWebLanding('/','?openApp=1',false),false);});
test('share, settings and navigation deep links bypass the introduction',()=>{for(const path of ['/share/trip','/share/group','/share/route','/offline','/settings'])assert.equal(shouldShowWebLanding(path,'',false),false);for(const query of ['?destination=Rome','?capture=navigation','?start=1,2&end=3,4'])assert.equal(shouldShowWebLanding('/',query,false),false);});
test('only this same-origin landing iframe can request opening the app',()=>{const frame={};assert.equal(validWebEntryMessage({origin:'https://velunivo.test',source:frame,data:OPEN_WEB_APP},'https://velunivo.test',frame),true);for(const event of [{origin:'https://evil.test',source:frame,data:OPEN_WEB_APP},{origin:'https://velunivo.test',source:{},data:OPEN_WEB_APP},{origin:'https://velunivo.test',source:frame,data:{type:OPEN_WEB_APP}}])assert.equal(validWebEntryMessage(event,'https://velunivo.test',frame),false);});

test('web storage migration keeps the immediate entry preference local',()=>{
 const keys=['vehicles-v1',WEB_ENTRY_KEY,'places-v1'];
 const legacy=legacyStorageEntries({length:keys.length,key:i=>keys[i],getItem:key=>key===WEB_ENTRY_KEY?'true':'data'});
 assert.deepEqual(legacy,[['vehicles-v1','data'],['places-v1','data']]);
});
test('recover only on undecided ordinary visits and respect explicit routes',()=>{
 assert.equal(webEntryTarget('/','',null),'recover');
 assert.equal(webEntryTarget('/','?source=pwa',null),'recover');
 assert.equal(webEntryTarget('/','?landing=1',null),'landing');
 assert.equal(webEntryTarget('/','?openApp=1',null),'app');
 assert.equal(webEntryTarget('/settings','',null),'app');
 assert.equal(webEntryTarget('/','', 'true'),'app');
 assert.equal(webEntryTarget('/','', 'false'),'landing');
});
test('an old moved preference is honored, unavailable or blocked storage shows the introduction',async()=>{
 assert.equal(await recoverWebEntry(async()=>'true'),true);
 assert.equal(await recoverWebEntry(async()=>null),false);
 assert.equal(await recoverWebEntry(async()=>{throw new Error('denied');}),false);
 if(typeof indexedDB==='undefined')assert.equal(await recoverWebEntry(readPreviousWebEntry),false);
 assert.equal(await recoverWebEntry(()=>new Promise(()=>{}),5),false);
});

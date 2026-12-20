// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {checkUtility} from '../scripts/m365-inspection/updates.mjs';

test('version check uses only public metadata and separates firmware status', async () => {
  const request = async (url, opts) => {
    assert.equal(url, 'https://utility.cfw.sh/web/version.json');
    assert.equal(opts.credentials, 'omit');
    return Response.json({package_name:'utility_flutter', version:'4.10.1', build_number:'80'});
  };
  for (const [v,b,expected] of [['4.9.9','90','update available'],['4.10.1','79','update available'],
    ['4.10.1','80','current'],['4.11.0','70','local ahead']]) {
    const result = await checkUtility(v,b,request);
    assert.equal(result.utility,expected);
    assert.match(result.shfw,/unknown/);
  }
  await assert.rejects(checkUtility('4a','90',request),/Invalid/);
  await assert.rejects(checkUtility('4.0.0','90',async()=>Response.json({})),/Unexpected/);
  await assert.rejects(checkUtility('4.0.0','90',async()=>Response.error()),/unavailable/);
});

import {checkAnnouncements} from '../scripts/m365-inspection/announcements.mjs';
test('public announcements exclude other models and cannot establish compatibility', async () => {
  const source = async url => {
    assert.equal(url,'https://t.me/s/scooterhackingupdates');
    return new Response(['3.9.9','3.13.1','5.0.1','3.14.2 Beta'].map((v,i)=>
      '<div data-post="scooterhackingupdates/'+i+'"><b>SHFW '+v+' is now available.</b></div>').join(''));
  };
  const result = await checkAnnouncements('3.12.4',source);
  assert.equal(result.newestObservedAnnouncement.version,'3.13.1');
  assert.equal(result.newerAnnouncement,true);
  assert.equal(result.compatibleUpdate,'unknown');
  assert.equal((await checkAnnouncements('3.12.4',async()=>new Response(''))).newerAnnouncement,null);
  await assert.rejects(checkAnnouncements('bad',source));
  await assert.rejects(checkAnnouncements('3.12.4',async()=>Response.error()));
});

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

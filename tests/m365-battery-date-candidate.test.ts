// SPDX-License-Identifier: AGPL-3.0-only
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {batteryDateCandidate} from '../scripts/m365-inspection/batteryDateCandidate';
test('candidate packed battery date rejects unavailable and invalid calendar values',()=>{
  assert.equal(batteryDateCandidate((24<<9)|(2<<5)|29),'2024-02-29');
  assert.equal(batteryDateCandidate((23<<9)|(2<<5)|29),null);
  assert.equal(batteryDateCandidate(0),null);
  assert.equal(batteryDateCandidate(0xffff),null);
  assert.equal(batteryDateCandidate((24<<9)|(13<<5)|1),null);
});

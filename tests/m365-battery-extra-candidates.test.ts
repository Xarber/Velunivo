// SPDX-License-Identifier: AGPL-3.0-only
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {batteryHealthCandidate,balancingGroupsCandidate} from '../scripts/m365-inspection/batteryExtraCandidates';
test('candidate battery fields retain invalid and unavailable values as unknown',()=>{
 assert.equal(batteryHealthCandidate(91),91);assert.equal(batteryHealthCandidate(101),null);assert.equal(batteryHealthCandidate(65535),null);
 assert.deepEqual(balancingGroupsCandidate(0),[]);assert.deepEqual(balancingGroupsCandidate(0x201),[1,10]);assert.equal(balancingGroupsCandidate(0x400),null);
});

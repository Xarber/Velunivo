// SPDX-License-Identifier: AGPL-3.0-only
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {observedThreeActionTrigger} from '../scripts/m365-inspection/customTriggerCandidate';
test('candidate decodes physically observed trigger records only',()=>{
 assert.deepEqual(observedThreeActionTrigger([0x2101,2,0,0]),{targetProfile:1,actions:['brake','throttle','throttle'],provenance:'candidate-observed-patterns'});
 assert.deepEqual(observedThreeActionTrigger([0x1102,2,0,0]),{targetProfile:2,actions:['brake','brake','throttle'],provenance:'candidate-observed-patterns'});
 assert.deepEqual(observedThreeActionTrigger([0x2101,1,0,0]),{targetProfile:1,actions:['brake','throttle','brake'],provenance:'candidate-observed-patterns'});
 assert.deepEqual(observedThreeActionTrigger([0x2103,2,0,0]),{targetProfile:3,actions:['brake','throttle','throttle'],provenance:'candidate-observed-patterns'});
 assert.deepEqual(observedThreeActionTrigger([0x1201,2,0,0]),{targetProfile:1,actions:['throttle','brake','throttle'],provenance:'candidate-observed-patterns'});
 assert.equal(observedThreeActionTrigger([0,0,0,0]),null);
 assert.equal(observedThreeActionTrigger([0x2201,2,0,0]),null);
 assert.equal(observedThreeActionTrigger([0x2101,2,0,1]),null);
 assert.equal(observedThreeActionTrigger([0x2101,0x12,0,0]),null);
 assert.equal(observedThreeActionTrigger(Array(4)),null);
});

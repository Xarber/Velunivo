// SPDX-License-Identifier: AGPL-3.0-only
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {customTriggerCandidatePlan} from '../scripts/m365-inspection/customTriggerPlan';
test('candidate trigger plan preserves the original words for explicit recovery',()=>{
 const p=customTriggerCandidatePlan({slot:1,original:[0x2101,2,0,0],target:3,actions:['brake','throttle','throttle']});
 assert.deepEqual([...p.steps[0].request],[0x20,0x32,0xba,0x03,0x21]);
 assert.deepEqual([...p.recovery[0].request],[0x20,0x32,0xba,0x01,0x21]);
 assert.deepEqual([...p.recovery[2].request],[0x20,0x32,0xbb,0x02,0]);
 const b=customTriggerCandidatePlan({slot:1,original:[0x2101,2,0,0],target:3,actions:['button-single','button-double','brake']});
 assert.deepEqual([...b.steps[0].request],[0x20,0x32,0xba,0x03,0x43]);
 assert.deepEqual([...b.steps[2].request],[0x20,0x32,0xbb,0x01,0x00]);
 assert.throws(()=>customTriggerCandidatePlan({slot:1,original:[0,0,0,0],target:1,actions:['brake','brake','brake']}),/baseline/);
 assert.throws(()=>customTriggerCandidatePlan({slot:1,original:[0x2101,2,0,0],target:1,actions:Array(3) as never}),/actions/);
});

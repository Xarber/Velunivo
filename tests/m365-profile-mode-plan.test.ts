// SPDX-License-Identifier: AGPL-3.0-only
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {profileModeExperimentPlan} from '../scripts/m365-inspection/profileModePlan';
test('profile mode experiment preserves the entry sound and provides explicit recovery',()=>{
 const plan=profileModeExperimentPlan({originalProfile:3,alternateProfile:2,originalEntryWord:0x0103,targetMode:2});
 assert.deepEqual([...plan.steps[2].request],[0x20,0x32,0x91,0x02,0x01]);
 assert.deepEqual([...plan.steps[6].request],[0x20,0x32,0x91,0x03,0x01]);
 assert.deepEqual([...plan.recovery[2].request],[0x20,0x32,0xb2,0x03,0x00]);
 assert.throws(()=>profileModeExperimentPlan({originalProfile:3,alternateProfile:3,originalEntryWord:0x0103,targetMode:2}),/different/);
 assert.throws(()=>profileModeExperimentPlan({originalProfile:3,alternateProfile:2,originalEntryWord:0x0104,targetMode:2}),/entry word/);
});

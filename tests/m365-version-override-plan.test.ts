// SPDX-License-Identifier: AGPL-3.0-only
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {decodeVersionOverride,versionOverrideWrite} from '../scripts/m365-inspection/versionOverridePlan';
test('research override planning preserves nibble order and disabled sentinel',()=>{
 assert.deepEqual(decodeVersionOverride(0x5129),{enabled:true,digits:[5,1,2,9]});
 assert.deepEqual([...versionOverrideWrite('drv',[5,1,5,5])],[0x20,0x32,0xea,0x55,0x51]);
 assert.deepEqual([...versionOverrideWrite('bms',null)],[0x20,0x32,0xeb,0,0]);
 assert.throws(()=>versionOverrideWrite('other' as never,null),/Unknown component/);
 assert.throws(()=>versionOverrideWrite('ble',[0,0,0,0]),/disabled/);
 assert.throws(()=>versionOverrideWrite('ble',[1,2,3,16]),/digits/);
 assert.throws(()=>versionOverrideWrite('ble',Array(4) as unknown as [number,number,number,number]),/digits/);
});

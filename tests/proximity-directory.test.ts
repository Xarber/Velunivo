// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {proximityAvailability,proximityChoices} from '../src/core/proximityDirectory';

const vehicles=['sharing-scooter','sim','other','unpaired','missing','mismatch','offline','active'].map(id=>({id}));

test('only real, saved compatible links are listed, including offline settings',()=>{
  const queried:string[]=[];
  const availability=proximityAvailability(vehicles,id=>id==='unpaired'?undefined:{
    vehicleId:id==='mismatch'?'active':id,simulated:id==='sim',
    pluginId:id==='other'?'other':'xiaomi-m365-v1',
    identity:{model:'fixture',serial:id==='missing'?undefined:id}
  },id=>{queried.push(id);return id==='active';});
  assert.equal(availability,'------o+');
  assert.deepEqual(queried,['offline','active']);
  const initial=proximityChoices(vehicles,availability,undefined,'offline');
  assert.deepEqual(initial.options.map(o=>o.id),['offline','active']);
  assert.equal(initial.active?.id,'offline');
  assert.equal(proximityChoices(vehicles,availability,'active','offline').active?.id,'active');
  assert.equal(proximityChoices(vehicles,availability,undefined,'unpaired').active,undefined);
});

test('one pairing opens directly, and removal never silently retargets a selection',()=>{
  assert.equal(proximityChoices(vehicles,'------o-',undefined,'other').active?.id,'offline');
  assert.equal(proximityChoices(vehicles,'------o-','active','offline').active,undefined);
  assert.deepEqual(proximityChoices(vehicles,'',undefined,'active').options,[]);
});

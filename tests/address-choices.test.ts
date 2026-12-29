// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {addressChoices} from '../src/core/addressChoices';
import type { AddressResult } from '../src/core/addresses';

const first: AddressResult = {name:'Station',address:'Square',label:'Station, Square',coordinate:[0,0.001]};
const next: AddressResult = {...first, coordinate:[0,0.002]};
const unique: AddressResult = {...first, name:'Museum',label:'Museum, Square'};

test('equal station names preserve both locations and bookmark only the chosen point',()=>{
  const results=[first,next,unique,{...first}];
  const options=addressChoices(results,[{id:'one',name:'Renamed',address:first.label,coordinate:first.coordinate}],[0,0],'km');
  assert.deepEqual(options.map(x=>x.result),[first,next,unique]);
  assert.deepEqual(options.map(x=>x.hint),['≈ 110 m','≈ 220 m','']);
  assert.deepEqual(options.map(x=>x.saved),[true,false,false]);
  assert.equal(new Set(options.map(x=>x.key)).size,3);
  assert.equal(results.length,4);
  assert.deepEqual(addressChoices([first,next],[],[0,0],'mi').map(x=>x.hint),['≈ 360 ft','≈ 0.1 mi']);
});
test('ties or no GPS use the result coordinates without changing the saved address',()=>{
  const west={...next,coordinate:[0,-0.001] as [number,number]};
  for(const origin of [undefined,[0,0] as [number,number]]){
    const choices=addressChoices([first,west],[],origin,'km');
    assert.deepEqual(choices.map(c=>c.hint),['0.00100, 0.00000','-0.00100, 0.00000']);
    assert.equal(choices[1].result.label,first.label);
  }
  assert.equal(addressChoices([first,next],[],first.coordinate,'km')[0].hint,'0.00100, 0.00000');
  assert.deepEqual(addressChoices([],[],undefined,'mi'),[]);
});

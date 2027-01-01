// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankName,editName,nameInput,replaceName} from '../src/core/libraryName';

test('the iOS name editor keeps its original seed across typing, backspace and paste',()=>{
  let draft=blankName;
  for(const entry of ['P','Pa','Par','Park','Par','Park · 東門']){
    draft=editName(draft,entry);
    assert.equal(draft.text,entry);
    assert.equal(draft.revision,0);
    assert.deepEqual(nameInput(draft,true),{defaultValue:''});
    assert.deepEqual(nameInput(draft,false),{value:entry});
  }
  assert.equal(replaceName(draft,'Other address',true),draft);
  assert.deepEqual(replaceName(draft,''),{revision:1,text:'',seed:''});
});

test('addresses seed a blank field, later edits survive and an explicit reset allows the same suggestion again',()=>{
  const suggestion=replaceName(blankName,'Park',true);
  assert.deepEqual(nameInput(suggestion,true),{defaultValue:'Park'});
  const edited=editName(suggestion,'Park entrance');
  assert.equal(replaceName(edited,'A different street',true),edited);
  assert.equal(replaceName(edited,'Park entrance'),edited);
  const cleared=replaceName(edited,'');
  const same=replaceName(cleared,'Park',true);
  assert.ok(same.revision>suggestion.revision);
  assert.equal(same.text,'Park');
  assert.equal(replaceName(same,'Milan').text,'Milan');
});

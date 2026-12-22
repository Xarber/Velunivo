// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {changePair,profileAction,RideProfileStart} from '../src/bluetooth/plugins/rideProfiles';
import {readPreferences} from '../src/bluetooth/plugins/shfwPreferences';
import {activityTestData} from '../src/core/activityTestData';
import {androidLiveContent} from '../src/core/androidLiveUpdate';

const preferences=readPreferences(JSON.stringify({autoProfile:true,primaryProfile:3,alternateProfile:1,
  labels:[{name:'Quiet'},null,{name:'Commute'}]}));
const ready={status:'ready',active:2,checkedAt:1000} as const;
test('stored automation is opt-in and never uses an ambiguous pair',()=>{
  for(const s of [null,'{','{}','{"autoProfile":true}','{"autoProfile":true,"primaryProfile":1,"alternateProfile":1}'])
    assert(!readPreferences(s).autoProfile);
  assert(preferences.autoProfile);
  assert.deepEqual(changePair(preferences,true,1),{primaryProfile:1,alternateProfile:3});
  assert.deepEqual(changePair(preferences,false,3),{primaryProfile:1,alternateProfile:3});
  assert.deepEqual(changePair(preferences,false,2),{primaryProfile:3,alternateProfile:2});
});
test('a ride start gets a single chance, even after a manual switch or a reconnect',()=>{
  const ride=new RideProfileStart(1000);
  assert.equal(ride.take(preferences,{status:'checking'},false,1020),undefined);
  assert.equal(ride.take(preferences,ready,false,2000),3);
  assert.equal(ride.take(preferences,ready,false,3000),undefined);
  assert.equal(new RideProfileStart(1000).take(preferences,ready,false,21500),undefined);
  for(const first of [
    {...ready,active:3 as const},{...ready,busy:'profile' as const},{...ready,recovery:true},
  ]){
    const opportunity=new RideProfileStart(1000);
    assert.equal(opportunity.take(preferences,first,false,1500),undefined);
    assert.equal(opportunity.take(preferences,ready,false,2000),undefined);
  }
  for(const charging of [false,true]){
    const opportunity=new RideProfileStart(1000);
    assert.equal(opportunity.take({...preferences,autoProfile:charging},ready,charging,1500),undefined);
    assert.equal(opportunity.take(preferences,ready,false,3000),undefined);
  }
});
test('Live Activity offers primary or alternate with session-bound absolute targets',()=>{
  const target=profileAction('v',100,preferences,ready,2000)!;
  assert.equal(target.profile,3);assert.equal(target.name,'Commute');
  const alt=profileAction('v',100,preferences,{...ready,active:3},2000)!;
  assert.equal(alt.name,'Quiet');assert.equal(alt.profile,1);assert.notEqual(alt.target,target.target);
  assert.notEqual(profileAction('v',101,preferences,ready,2000)?.target,target.target);
  assert(!profileAction('v',100,preferences,ready,40000));
  assert(!profileAction('v',100,{...preferences,autoProfile:false},ready,2000));
  assert(!profileAction('v',100,preferences,{...ready,busy:'profile'},2000));
  const preview=activityTestData('recording',{profileNumber:1,profileTarget:target.target});
  assert.equal(preview.profileTarget,'vehicle-profile:demo');
  for(const kind of ['shared','vehicle-pairing'] as const)assert(!activityTestData(kind,preview).profileTarget);
  const props={...preview,profileTarget:target.target};
  for(const id of ['velunivo-test','velunivo-spectator','velunivo-recording','velunivo-navigation','velunivo-vehicle'] as const){
    const content=androidLiveContent(id,props,'velunivo:///','Old','viewers');
    assert.equal(content.profileTarget,id==='velunivo-test'||id==='velunivo-spectator'?undefined:target.target);
  }
});


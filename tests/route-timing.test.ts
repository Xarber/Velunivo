// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {estimate} from '../src/core/eta';
import {routeLengths} from '../src/core/geo';
import {routeLayers} from '../src/core/routeLayers';
import {defaultProfile, type Route} from '../src/core/types';

const fixture = (): Route => ({
  id:'ride', name:'Comparison', source:'valhalla', kind:'bike', warnings:[],
  coordinates:[0,1,1,2.5,4,5,9,10].map(i=>[12+i*.001,42]),
  steps:[0,2,3,7].map((index,i)=>({index,sign:[0,-2,2,4][i],distance:0,text:'Turn'})),
  details:{
    average_speed:[[0,1,17],[3,4,30]], max_speed:[[3,5,14]],
    road_class:[[2,3,'LIVING_STREET'],[5,6,'CYCLEWAY']], surface:[[4,5,'GRAVEL']],
  }
});
const profile = {...defaultProfile, maxSpeed:32, ridingLimit:25, cruiseFactor:.8, stopDelay:6, acceleration:1.6};
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' vs '+expected);

test('successive ETA queries match independent segment sums, including repeated coordinates and backward seeks',()=>{
  const route=fixture(), d=routeLengths(route.coordinates);
  for (const learned of [true,false,true]) {
    const p={...profile,learnedRideCount:learned?3:2,learnedSpeedKmh:13};
    const speed=learned?13:20;
    for(const start of [-5,0,...d,d.at(-1)!+1,...d.slice(1).reverse().map(v=>v*.82)]) {
      let seconds=0, meters=0;
      // Original calculation, with independently evaluated speed constraints for this fixture.
      for (const [i,limit] of [17,25,10,14,12,18,25].entries()) {
        const part=Math.max(0,d[i+1]-Math.max(d[i],start));
        seconds+=part/(Math.min(limit,speed)/3.6);
        meters+=part;
      }
      const turns=Number(d[2]>start)+Number(d[3]>start);
      if(!learned)seconds+=turns*(6+speed/3.6/1.6/2);
      const result=estimate(route,p,start);
      near(result.seconds,seconds);
      near(result.meters,meters);
      near(result.minimumSeconds,meters/(25/3.6));
      assert.equal(result.turns,turns);
      assert.equal(result.learned,learned);
    }
  }
});
test('replacing route details, geometry or vehicle settings invalidates the appropriate timing',()=>{
  const route=fixture();
  const first=estimate(route,profile);
  near(estimate(route,{...profile,stopDelay:10}).seconds,first.seconds+8);
  route.details={max_speed:[[0,7,5]]};
  const slower=estimate(route,profile);
  assert.ok(slower.seconds>first.seconds);
  route.coordinates=route.coordinates.map(([lon,lat])=>[lon,lat+.5]);
  assert.ok(estimate(route,profile).meters<first.meters);
  route.steps=[];
  const low=estimate(route,{...profile,ridingLimit:4});
  near(low.seconds,low.meters/(4*profile.cruiseFactor/3.6));
  route.coordinates=[];
  assert.equal(estimate(route,profile).seconds,0);
  assert.equal(estimate(route,profile).meters,0);
});
test('outbound and return lines stay connected through the turnaround without altering source points',()=>{
  const route={...fixture(),returnStartIndex:5}, coords=route.coordinates.slice(), d=routeLengths(coords);
  for (const from of [undefined,0,1,d[2],d[4]+1,d[5],d[6],d[7],Infinity]) {
    const layers=routeLayers([route],route,from);
    const get=(name:string)=>layers.find(l=>l.id==='ride-'+name)?.coordinates;
    const ahead=get('selected'),behind=get('completed'),back=get('return');
    assert.equal(!!back,from===undefined||from<d[5]);
    assert.equal(!!ahead,from===undefined||from<d[7]);
    if(back)assert.deepEqual(ahead!.at(-1),back[0]);
    if(behind&&ahead)assert.deepEqual(behind.at(-1),ahead[0]);
    assert.deepEqual(route.coordinates,coords);
  }
  assert.deepEqual(routeLayers([],null),[]);
});

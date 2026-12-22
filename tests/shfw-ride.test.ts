// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {WheelSampler,WheelEvidence,wheelSuggestion,readEvidence,REQUIRED_PAIRS} from '../src/bluetooth/plugins/shfwCalibration';
import {normalizeLabel,PROFILE_ICONS,readPreferences} from '../src/bluetooth/plugins/shfwPreferences';
import {SunsetTrigger,afterSunset} from '../src/bluetooth/plugins/shfwSunset';
import type {Fix} from '../src/core/types';
import type {Reading} from '../src/bluetooth/types';

const base=Date.UTC(2026,5,21,11);
const fix=(timestamp:number):Fix=>({timestamp,coordinate:[12.5,41.9],accuracy:4,heading:359,speedSource:'gps',speed:5});
const dash=(timestamp:number):Reading=>({timestamp,value:4.7,unit:'m/s',source:'vehicle'});
test('wheel estimate uses the current diameter times median GPS/dashboard with stable time-matched evidence',()=>{
 const sampler=new WheelSampler();let data:WheelEvidence={diameter:8.5,ratios:[]};
 for(let i=0;i<REQUIRED_PAIRS+2;i++){
  const t=base+i*1000;
  data=sampler.accept({...fix(t),heading:i%2?1:359},dash(t-250),data,t)??data;
  assert.equal(sampler.accept(fix(t),dash(t),data,t),undefined);
  if(i<REQUIRED_PAIRS+1)assert.equal(wheelSuggestion(data),undefined);
 }
 assert.equal(data.ratios.length,REQUIRED_PAIRS);assert.equal(wheelSuggestion(data),9);assert.equal(data.diameter,8.5);
 assert.deepEqual(readEvidence(JSON.stringify(data)),data);
 for(const ratios of [Array(40).fill(1.7),[...Array(20).fill(1.2),...Array(40).fill(.8)]])assert.equal(wheelSuggestion({...data,ratios}),undefined);
 for(const invalid of ['oops','null','{"diameter":10,"ratios":[null]}','{"diameter":10,"ratios":[1.45]}'])assert.equal(readEvidence(invalid),undefined);
});
test('stale, unmatched, simulated, estimated, inaccurate, turning or accelerating readings do not calibrate',()=>{
 const data={diameter:10,ratios:[]};
 for(const scenario of ['delayed','simulated','outlier','accuracy','estimated','turn','accel','stale','wrongUnit','future','gaps']){
  const sampler=new WheelSampler();
  for(let i=0;i<10;i++){
   const now=base+i*(scenario==='gaps'?5000:1000);const a=fix(now),b=dash(now);
   if(scenario==='delayed')b.timestamp-=1500;
   if(scenario==='simulated')b.source='simulator';
   if(scenario==='outlier')b.value=2;
   if(scenario==='accuracy')a.accuracy=25;
   if(scenario==='estimated')a.speedSource='estimated';
   if(scenario==='turn')a.heading=30*i;
   if(scenario==='accel')a.speed=i%2?4:5;
   if(scenario==='wrongUnit')b.unit='V';
   if(scenario==='future')b.timestamp+=500;
   assert.equal(sampler.accept(a,b,data,now+(scenario==='stale'?3000:0)),undefined,scenario);
  }
 }
});
test('night lighting respects local solar position, stale fixes, manual activation and a new night',()=>{
 const night=base+12*3600000;
 assert(!afterSunset(fix(base),base));assert(afterSunset(fix(night),night));
 assert(!afterSunset(fix(night),night+180000));assert(!afterSunset({...fix(night),coordinate:[-170,40]},night));
 const trigger=new SunsetTrigger();
 assert(!trigger.due(fix(base),base));assert(trigger.due(fix(night),night));assert(!trigger.due(fix(night+120000),night+120000));
 for(const time of [base+86400000,base+86400000+11*60000])assert(!trigger.due(fix(time),time));
 assert(trigger.due(fix(night+86400000),night+86400000));
 const manual=new SunsetTrigger();manual.manual(night-30000);assert(!manual.due(fix(night),night));
});
test('labels sanitize names and allow only bounded vector icons, and automations default off',()=>{
 const prefs=readPreferences(null);assert.equal(prefs.labels.length,3);assert(!prefs.autoLights&&!prefs.calibration);
 assert(Object.keys(PROFILE_ICONS).length>=20);
 assert.deepEqual(normalizeLabel({name:'  City\n',icon:'leaf-outline'}),{name:'City',icon:'leaf-outline'});
 const saved=readPreferences('{"labels":[{"name":"123456789012345678901","icon":"toString"}],"autoLights":"yes","calibration":true}');
 assert.equal(saved.labels[0].name.length,18);assert.equal(saved.labels[0].icon,undefined);
 assert(saved.calibration&&!saved.autoLights);
});

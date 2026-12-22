import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TravelHeadingTracker} from '../src/core/travelHeading';
import type {Fix} from '../src/core/types';
test('only recording bypasses route confirmation and keeps the pocket correction and GPS fallback',()=>{
 const free=new TravelHeadingTracker(true),navigation=new TravelHeadingTracker();
 const start=Date.now(),fallback={heading:0,source:'GPS direction'};
 const fix:Fix={coordinate:[12,42],timestamp:start,speed:5,heading:0,accuracy:4};
 for(const tracker of [free,navigation])tracker.next(fix,{heading:0,timestamp:start},true,fallback,start);
 const sensor={heading:70,timestamp:start+50};
 assert.equal(free.next(fix,sensor,true,fallback,start+50).heading,70);
 assert.equal(navigation.next(fix,sensor,true,fallback,start+50).heading,0);
 const last=start+8300;
 const corrected=free.next({...fix,timestamp:last},{heading:70,timestamp:last},true,fallback,last);
 assert.equal(corrected.travelOverride,true);assert.equal(corrected.heading,0);
 assert.equal(free.next({...fix,timestamp:last,heading:55},sensor,false,fallback,last).heading,55);
});

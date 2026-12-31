import test from 'node:test';import assert from 'node:assert/strict';import {watchLocation} from '../src/services/watchLocation.web';import {displayableFix,freshFix} from '../src/core/rideView';
test('browser watcher requests high accuracy, polls stationary positions and stops cleanly',async t=>{t.mock.timers.enable({apis:['setInterval']});let options:unknown,cleared=0,polled=0;const oldNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),oldDocument=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:{watchPosition(_success:unknown,_error:unknown,opts:unknown){options=opts;return 17;},getCurrentPosition(success:(p:unknown)=>void){polled++;success({timestamp:Date.now(),coords:{latitude:45,longitude:9,accuracy:200,altitude:null,altitudeAccuracy:null,heading:null,speed:null}});},clearWatch(id:number){assert.equal(id,17);cleared++;}}}});Object.defineProperty(globalThis,'document',{configurable:true,value:{visibilityState:'visible',addEventListener(){},removeEventListener(){}}});try{const samples:unknown[]=[];const watch=await watchLocation({},p=>samples.push(p));assert.deepEqual(options,{enableHighAccuracy:true,maximumAge:0,timeout:12000});t.mock.timers.tick(10000);assert.equal(polled,1);assert.equal(samples.length,1);watch.remove();t.mock.timers.tick(10000);assert.equal(polled,1);assert.equal(cleared,1);}finally{if(oldNavigator)Object.defineProperty(globalThis,'navigator',oldNavigator);else Reflect.deleteProperty(globalThis,'navigator');if(oldDocument)Object.defineProperty(globalThis,'document',oldDocument);else Reflect.deleteProperty(globalThis,'document');}});
test('approximate map fixes never become precise navigation evidence',()=>{const f={coordinate:[9,45] as [number,number],accuracy:200,speed:null,timestamp:Date.now()};assert.equal(displayableFix(f),true);assert.equal(freshFix(f),false);assert.equal(displayableFix({...f,timestamp:f.timestamp-31000}),false);assert.equal(displayableFix({...f,coordinate:[NaN,45]}),false);});
test('Safari 2001-epoch fixes are corrected without refreshing stale or invalid data',async()=>{const {browserLocationTimestamp}=await import('../src/services/browserLocationTimestamp');const now=Date.now();assert.equal(browserLocationTimestamp(now-978307200000-12,now),now-12);assert.equal(browserLocationTimestamp(now-12,now),now-12);assert.equal(browserLocationTimestamp(now-978307200000-60000,now),now-978307200000-60000);assert.equal(browserLocationTimestamp(0,now),0);assert.ok(Number.isNaN(browserLocationTimestamp(NaN,now)));});
test('a Safari recovery request that never replies cannot permanently block later requests',async t=>{t.mock.timers.enable({apis:['Date','setInterval'],now:1000000});const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator'),doc=Object.getOwnPropertyDescriptor(globalThis,'document');let polls=0,deliver:(p:any)=>void=()=>{},receives=0;Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:{watchPosition(){return 3;},clearWatch(){},getCurrentPosition(success:any){polls++;deliver=success;}}}});Object.defineProperty(globalThis,'document',{configurable:true,value:{visibilityState:'visible',addEventListener(){},removeEventListener(){}}});try{const watcher=await watchLocation({},()=>receives++);t.mock.timers.tick(5000);assert.equal(polls,1);t.mock.timers.tick(15000);assert.equal(polls,2);const late=deliver;watcher.remove();late({timestamp:Date.now(),coords:{latitude:45,longitude:9,accuracy:10}});assert.equal(receives,0);}finally{if(nav)Object.defineProperty(globalThis,'navigator',nav);else Reflect.deleteProperty(globalThis,'navigator');if(doc)Object.defineProperty(globalThis,'document',doc);else Reflect.deleteProperty(globalThis,'document');}});
test('old map pins remain visible without becoming fresh guidance evidence',async()=>{const {retainedMapFix}=await import('../src/core/rideView');const now=100000,f={coordinate:[9,45] as [number,number],timestamp:now-60000,accuracy:10,speed:null};assert(retainedMapFix(f,now));assert(!displayableFix(f,now));assert(!freshFix(f,now));assert(!retainedMapFix({...f,coordinate:[Infinity,45]},now));});

test('WebKit recovers after suspension, ignores old fixes and respects permission denial',async t=>{
  const now=1700000000000;
  t.mock.timers.enable({apis:['Date','setInterval'],now});
  const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const doc=Object.getOwnPropertyDescriptor(globalThis,'document');
  const watchers:{ok:(p:unknown)=>void;fail:(e:{code:number})=>void}[]=[];
  const samples:number[]=[],errors:string[]=[],cleared:number[]=[];
  let visibility=()=>{};
  const polls:((p:unknown)=>void)[]=[];
  const mockDoc={visibilityState:'visible',addEventListener(_:string,fn:()=>void){visibility=fn;},removeEventListener(){}};
  const geo={
    watchPosition(ok:typeof watchers[number]['ok'],fail:typeof watchers[number]['fail']){return watchers.push({ok,fail});},
    getCurrentPosition(fn:typeof polls[number]){polls.push(fn);},clearWatch(id:number){cleared.push(id);},
  };
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:geo}});
  Object.defineProperty(globalThis,'document',{configurable:true,value:mockDoc});
  const point=(timestamp:number)=>({timestamp,coords:{latitude:45,longitude:9,accuracy:7}});
  try{
    const watcher=await watchLocation({},p=>samples.push(p.timestamp),e=>errors.push(e));
    watchers[0].ok(point(now));watchers[0].fail({code:3});assert.deepEqual(errors,[]);
    t.mock.timers.tick(4000);assert.equal(polls.length,1);
    watchers[0].ok(point(now+4000));polls[0](point(now+2000));
    mockDoc.visibilityState='hidden';visibility();t.mock.timers.tick(24000);
    assert.deepEqual(cleared,[1]);assert.equal(polls.length,1);
    mockDoc.visibilityState='visible';visibility();assert.equal(watchers.length,2);
    watchers[0].ok(point(Date.now()));watchers[1].ok(point(now-5000));
    assert.deepEqual(samples,[now,now+4000]);
    watchers[1].ok(point(Date.now()-978307200000));assert.equal(samples.at(-1),Date.now());
    watchers[1].fail({code:1});t.mock.timers.tick(30000);
    assert.deepEqual(errors,['Location permission denied']);assert.equal(watchers.length,2);
    assert.equal(polls.length,2);watcher.remove();assert.deepEqual(cleared,[1,2]);
  }finally{
    if(nav)Object.defineProperty(globalThis,'navigator',nav);else Reflect.deleteProperty(globalThis,'navigator');
    if(doc)Object.defineProperty(globalThis,'document',doc);else Reflect.deleteProperty(globalThis,'document');
  }
});

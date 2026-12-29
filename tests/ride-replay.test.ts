import {test} from 'node:test';
import assert from 'node:assert/strict';
import {minimumRideDistance,qualifiesRecordedRide,appendSample,RecordedRide,RideSample} from '../src/core/recordings';
import {replayFrames,replayFrameAt} from '../src/core/rideReplay';
import {retainedReading,freshReading} from '../src/bluetooth/telemetry';
const ride:RecordedRide={id:'fixture',name:'A loop',vehicle:{id:'s',name:'Scooter',kind:'escooter',maxSpeed:25,ridingLimit:20},startedAt:100000,startLabel:'Start',endLabel:'Finish',status:'finished',samples:3,chunks:1,meters:150,preview:[]};
const sample=(x:number,time:number,battery?:number):RideSample=>({fix:{coordinate:[x,0],accuracy:3,speed:2,timestamp:time},pathFix:{coordinate:[x,0],accuracy:3,speed:2,timestamp:time},compass:{heading:90,timestamp:time},accelerometer:{x:1,y:2,z:3,timestamp:time},gyroscope:null,...(battery!==undefined?{bluetooth:{vehicleId:'s',pluginId:'fixture',simulated:false,state:'connected',timestamp:time,fields:{batteryPercent:{value:battery,unit:'%',source:'vehicle',timestamp:time}}}}:{})});
test('nearby destinations use a hard fifteen metre floor; others require one hundred metres',()=>{assert.equal(minimumRideDistance({coordinates:[[0,0],[.0005,0]]}),15);assert.equal(minimumRideDistance({coordinates:[[0,0],[.002,0]]}),100);assert.equal(minimumRideDistance(null),100);assert.equal(minimumRideDistance({coordinates:[[0,0],[.005,0],[.0005,0]]}),15);assert.equal(qualifiesRecordedRide(14.99,15),false);assert.equal(qualifiesRecordedRide(15,15),true);assert.equal(qualifiesRecordedRide(99.9,100),false);assert.equal(qualifiesRecordedRide(100,100),true);assert.equal(qualifiesRecordedRide(NaN,100),false);});
test('a return trip accumulates both legs rather than measuring displacement',()=>{const first=sample(0,100000),away=sample(.0006,105000),home=sample(0,110000);let r=appendSample({...ride,meters:0},first,null);r=appendSample(r,away,first.pathFix!);r=appendSample(r,home,away.pathFix!);assert.ok(r.meters>100);assert.deepEqual(r.start,r.end);assert.equal(qualifiesRecordedRide(r.meters,100),true);});
test('replay seeks the saved timeline, preserves partial historical telemetry and never imports later readings',()=>{const frames=replayFrames(ride,[sample(0,100000,80),sample(.0005,105000),sample(0,110000,79)]);assert.equal(replayFrameAt(frames,-1),undefined);assert.equal(replayFrameAt(frames,4999)?.telemetry.fields.batteryPercent?.value,80);assert.equal(replayFrameAt(frames,5000)?.telemetry.fields.batteryPercent?.value,80);assert.equal(replayFrameAt(frames,10000)?.telemetry.fields.batteryPercent?.value,79);assert.equal(replayFrameAt(frames,10000)?.sample.accelerometer?.y,2);assert.ok(frames.at(-1)!.meters>100);assert.equal(frames[0].telemetry.fields.batteryPercent?.value,80);assert.equal(replayFrames(ride,[sample(0,100000)])[0].telemetry.fields.batteryPercent,undefined);});
test('last readings stay visible and become old at one minute without relaxing live freshness',()=>{const fields={batteryPercent:{value:79,unit:'%' as const,source:'vehicle' as const,timestamp:100000}};assert.equal(retainedReading(fields,'batteryPercent',159999)?.stale,false);assert.equal(retainedReading(fields,'batteryPercent',160000)?.stale,true);assert.equal(retainedReading(fields,'batteryPercent',1000000)?.reading.value,79);assert.equal(freshReading(fields,'batteryPercent',160000),undefined);});
test('seeking uses calibrated recorded headings without waiting for live compass alignment again',()=>{const samples=Array.from({length:24},(_,i)=>{const s=sample(i*.00006,100000+i*1000);s.fix={...s.fix,speed:6,heading:90};s.pathFix={...s.fix};s.compass={heading:0,timestamp:s.fix.timestamp};return s;});const frames=replayFrames(ride,samples),last=replayFrameAt(frames,23000)!;assert(last.compassHeading>75&&last.compassHeading<105);assert.equal(replayFrameAt(frames,23000)?.compassHeading,last.compassHeading);assert(frames[0].compassHeading<15);assert.equal(replayFrameAt(frames,0)?.compassHeading,frames[0].compassHeading);});

test('a sustained forty-five-degree pocket offset is calibrated in the recorded replay',()=>{const samples=Array.from({length:24},(_,i)=>{const s=sample(i*.00006,100000+i*1000);s.fix={...s.fix,speed:6,heading:90};s.pathFix={...s.fix};s.compass={heading:45,timestamp:s.fix.timestamp};return s;});const frames=replayFrames(ride,samples);assert(Math.abs(frames.at(-1)!.compassHeading-90)<5);assert(Math.abs(frames[0].compassHeading-45)<5);});

test('chunked preparation preserves every frame and can abandon a large replay',async()=>{
 const {prepareReplay}=await import('../src/core/rideReplay');
 const samples=Array.from({length:600},(_,i)=>sample(i*.00006,100000+i*1000,i%20===0?90-i/20:undefined));
 const frames=await prepareReplay(ride,samples,()=>true);
 assert.ok(frames);
 assert.deepEqual(frames,replayFrames(ride,[...samples].reverse()));
 assert.equal(frames[0].telemetry.capabilities,frames.at(-1)?.telemetry.capabilities);
 assert.notEqual(frames[0].telemetry.fields.batteryPercent?.value,frames.at(-1)?.telemetry.fields.batteryPercent?.value);
 let checks=0;
 assert.equal(await prepareReplay(ride,samples,()=>++checks<270),null);
 assert.ok(checks<samples.length);
});

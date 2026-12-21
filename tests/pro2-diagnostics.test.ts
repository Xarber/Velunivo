// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {cellSummary, decodeBattery, survey} from '../src/bluetooth/plugins/pro2Diagnostics';
import {profileBooleanBitCandidates} from '../scripts/m365-inspection/profileBitCandidates';
import {scalarWordCandidates} from '../scripts/m365-inspection/scalarCandidates';
import {scalarCandidatesFromCaptures} from '../scripts/m365-inspection/scalarCaptureAnalysis';
import {PRO2_SHFW_3124_LAYOUT} from '../src/bluetooth/plugins/pro2ShfwLayout';
import {buildCandidateRidingModePacket} from '../scripts/m365-inspection/modeWriteCandidate';
import {buildRidingModeWriteBody} from '../scripts/m365-inspection/protocol';
import {validPlain} from '../src/bluetooth/plugins/m365Packets';
const bytes = (...words: number[]) => Uint8Array.from(words.flatMap(v => [v & 255, v >> 8]));

test('Pro 2 layout keeps verified writes separate from candidate-only fields',()=>{
  const layout=PRO2_SHFW_3124_LAYOUT;
  assert.equal(layout.firmwareVersion,'3.12.4');
  assert.equal(layout.wordCount,256);
  assert.deepEqual(layout.profiles.baseAddresses,[1,60,119]);
  assert.deepEqual(layout.profiles.baseAddresses.map(base=>base+layout.profiles.alwaysOnHeadlight.relativeWord),[22,81,140]);
  assert.equal(layout.global.activeProfile.address,178);
  assert.deepEqual([layout.global.normalShutdownMinutes.address,layout.global.lockedShutdownMinutes.address],[247,248]);
  assert.equal(layout.global.normalShutdownMinutes.status,'verified-read-write-restore');
  assert.equal(layout.global.wheelSizeInches.status,'verified-write-restore-candidate-read');
  assert.equal(layout.profileCandidates.sports.speedLimit.status,'candidate-read');
});

test('Pro 2 mapping ledger has stable unique IDs and complete evidence states',()=>{
  const ledger=JSON.parse(readFileSync(fileURLToPath(new URL('../docs/PRO2_MAPPING_LEDGER.json',import.meta.url)),'utf8'));
  assert.equal(ledger.global.length,45);
  assert.equal(ledger.perProfile.profiles.length,3);
  assert.equal(ledger.perProfile.controls.length,51);
  assert.equal(ledger.notYetEnumeratedOperations.length,5);
  assert.deepEqual(ledger.notYetEnumeratedOperations.find((item:{id:string})=>item.id==='global.ridingMode'),{
    id:'global.ridingMode',label:'Riding mode: Drive / Eco / Sport',scope:'vehicle-global runtime state',
    read:'verified',write:'verified-restored',
    note:'Ordinary UART 0x75 decoded and button-verified (Drive=0, Eco=1, Sport=2). On this scooter, Sports-to-Drive-to-Sports and Sports-to-Eco-to-Sports were verified by independent register readbacks. Physical dashboard confirmation of these writes and production integration remain outstanding.',
  });
  const controls=[...ledger.global,...ledger.perProfile.controls,...ledger.notYetEnumeratedOperations];
  const ids=controls.map(({id})=>id);
  assert.equal(new Set(ids).size,ids.length);
  for(const control of controls) {
    assert.ok(ledger.readStates.includes(control.read),control.id);
    assert.ok(ledger.writeStates.includes(control.write),control.id);
    if(control.layoutRef) {
      const refs=control.layoutRef.includes('<mode>')
        ? ['sports','drive','eco'].map(mode=>control.layoutRef.replace('<mode>',mode))
        : [control.layoutRef];
      for(const path of refs) {
        let target:unknown=PRO2_SHFW_3124_LAYOUT;
        for(const key of (path as string).split('.')) {
          target=target!==null&&typeof target==='object'&&key in target ? (target as Record<string,unknown>)[key] : undefined;
        }
        assert.notEqual(target,undefined,`${control.id} references unknown layout path ${path}`);
        const status=(target as {status?:string}).status;
        if(control.read==='verified') assert.match(status??'',/verified/,control.id);
        if(control.read==='candidate') assert.match(status??'',/candidate/,control.id);
        if(control.write==='owner-blocked') assert.match(status??'',/owner-protected/,control.id);
        if(control.write==='verified-restored') assert.match(status??'',/verified/,control.id);
      }
    }
  }
});

test('ten groups preserve ties and calculate unrounded deviations', () => {
  const values = [4000, 4000, 4010, 4010, 4010, 4010, 4010, 4010, 4020, 4020];
  const cells = cellSummary(bytes(...values))!;
  assert.deepEqual(cells.calculated, {averageMV: 4010, spreadMV: 20, meanAbsoluteDeviationMV: 4, worstDeviationMV: 10});
  assert.equal(cells.groups.filter(g => g.highest).length, 2);
  assert.equal(cells.groups[0].deltaMV, -10);
  assert.equal(cellSummary(bytes(4000)), null);
  assert.equal(cellSummary(new Uint8Array(20)), null);
});

test('battery current is signed, charging is independent, unavailable data remains unknown', () => {
  assert.deepEqual(decodeBattery('pack', bytes(12000,101,-123,4050,0xff2a)), {
    remainingEstimateMAh:12000, percent:null, currentA:-1.23, voltageV:40.5, temperaturesC:[22,null],
  });
  assert.deepEqual(decodeBattery('status', bytes(64)), {charging:true});
  assert.deepEqual(decodeBattery('usage', bytes(12,40)), {cycles:12, chargingSessions:40});
  assert.deepEqual(decodeBattery('specification', bytes(1,12000,11900)), {firmwareWord:1, designMAh:12000, fullMAh:11900});
  assert.equal(decodeBattery('cells', new Uint8Array(20)), null);
  assert.equal(decodeBattery('usage', bytes(1)), null);
  assert.equal(decodeBattery('status', bytes(65535)), null);
});

test('configuration interpretation requires complete, consistent windows and bounded values', () => {
  const w = Array(256).fill(0);
  w[0] = 0xfaaf; w[178] = 2; w[81] = 4; w[247] = 30;
  const block = () => ({register:0, bytes:Array.from(bytes(...w))});
  const result = survey({base:block()})!;
  assert.deepEqual(result.profiles.map(p => p.alwaysOnHeadlight), [false,true,false]);
  assert.equal(result.lockedMinutes,0);
  assert.equal(result.globalWords.length,78);
  assert.equal(Object.keys(result.rawWordMap).length,256);
  assert.equal(result.rawWordMap[0],0xfaaf);
  assert.equal(result.rawWordMap[255],0);
  assert.equal(survey({}),null);
  assert.equal(survey({base:block(),bad:{register:178,bytes:[3,0]}}),null);
  assert.equal(survey({bad:{register:-1,bytes:[]}}),null);
  assert.equal(survey({bad:{register:0,bytes:[256,0]}}),null);
  w[248] = 9;
  assert.equal(survey({base:block()}), null);
});

test('editor correlations are firmware-specific, profile-relative and separate from raw data', () => {
  const w = Array(256).fill(0);
  w[0] = 0xfaaf; w[178] = 1;
  w.splice(238,3,3,12,4);
  w[60 + 16] = 0x0512; w[60 + 3] = 1100; w[60 + 32] = 0x0900;
  w[242] = 0x7f0f; w[243] = 0x3214; w[244] = 0xaa22; w[245] = 0xbb33; w[249] = 85;
  const read = () => survey({window:{register:0,bytes:Array.from(bytes(...w))}})!;
  const decoded = read();
  assert.equal(decoded.globalCandidates?.wheelInches,8.5);
  assert.deepEqual(decoded.globalCandidates?.brakeEndpoints,[34,170]);
  assert.deepEqual(decoded.globalCandidates?.throttleEndpoints,[51,187]);
  assert.deepEqual(decoded.globalCandidates?.controlGains,[20,50,15]);
  assert.equal(decoded.profiles[0].editorCandidates?.sports.speedLimitKmh,0);
  assert.equal(decoded.profiles[1].editorCandidates?.eco.maxPowerA,11);
  assert.deepEqual(decoded.profiles[1].editorCandidates?.sports,
    {speedLimitKmh:18,smoothnessMA:500,maxPowerA:0,boostPercent:9});
  assert.equal(decoded.profiles[1].editorCandidates?.entryBeepTypeCandidate,null);
  w[240] = 2;
  assert.equal(read().profiles[1].editorCandidates,null);
  assert.equal(read().globalCandidates,null);
});

test('all profile mode candidates preserve the three mode offsets and scale maximum power in amperes', () => {
  const w = Array(256).fill(0); w[0] = 0xfaaf; w[178] = 3; w.splice(238,3,3,12,4);
  const starts = [1,60,119];
  for (let profile=0; profile<3; profile++) {
    const start=starts[profile];
    w[start+16]=(((1000+profile*100)/100)<<8) | (40-profile*10);
    w[start+17]=(((300+profile*100)/100)<<8) | (23-profile*3);
    w[start+18]=(((100+profile*100)/100)<<8) | (10-profile*2);
    w[start+3]=1500+profile*100; w[start+7]=2000; w[start+11]=3000;
    w[start+32]=((5+profile)<<8);
  }
  const decoded=survey({window:{register:0,bytes:Array.from(bytes(...w))}})!;
  assert.deepEqual(decoded.profiles.map(profile=>profile.editorCandidates), [
    {sports:{speedLimitKmh:40,smoothnessMA:1000,maxPowerA:30,boostPercent:5},drive:{speedLimitKmh:23,smoothnessMA:300,maxPowerA:20},eco:{speedLimitKmh:10,smoothnessMA:100,maxPowerA:15},entrySoundCode:0,entryBeepTypeCandidate:null,displayCandidates:{main:{code:0,label:'Off'},idle:{code:0,label:'Off'},alternating:{code:0,label:'Off'},alternatingSourceCode:0},brakingCandidates:{minimumSpeedValue:0,overshootCurrentValue:0},currentLimitCandidates:{torqueIqValue:0,fieldIdValue:0}},
    {sports:{speedLimitKmh:30,smoothnessMA:1100,maxPowerA:30,boostPercent:6},drive:{speedLimitKmh:20,smoothnessMA:400,maxPowerA:20},eco:{speedLimitKmh:8,smoothnessMA:200,maxPowerA:16},entrySoundCode:0,entryBeepTypeCandidate:null,displayCandidates:{main:{code:0,label:'Off'},idle:{code:0,label:'Off'},alternating:{code:0,label:'Off'},alternatingSourceCode:0},brakingCandidates:{minimumSpeedValue:0,overshootCurrentValue:0},currentLimitCandidates:{torqueIqValue:0,fieldIdValue:0}},
    {sports:{speedLimitKmh:20,smoothnessMA:1200,maxPowerA:30,boostPercent:7},drive:{speedLimitKmh:17,smoothnessMA:500,maxPowerA:20},eco:{speedLimitKmh:6,smoothnessMA:300,maxPowerA:17},entrySoundCode:0,entryBeepTypeCandidate:null,displayCandidates:{main:{code:0,label:'Off'},idle:{code:0,label:'Off'},alternating:{code:0,label:'Off'},alternatingSourceCode:0},brakingCandidates:{minimumSpeedValue:0,overshootCurrentValue:0},currentLimitCandidates:{torqueIqValue:0,fieldIdValue:0}},
  ]);
});

test('paired brake and current-limit values remain candidate reads only',()=>{
  const w=Array(256).fill(0);w[0]=0xfaaf;w[178]=1;w.splice(238,3,3,12,4);
  for(const base of [1,60,119]) {w[base+27]=0x3702;w[base+31]=0x411e;}
  const result=survey({window:{register:0,bytes:Array.from(bytes(...w))}})!;
  assert.deepEqual(result.profiles.map(p=>p.editorCandidates?.brakingCandidates),[
    {minimumSpeedValue:2,overshootCurrentValue:55},{minimumSpeedValue:2,overshootCurrentValue:55},{minimumSpeedValue:2,overshootCurrentValue:55},
  ]);
  assert.deepEqual(result.profiles.map(p=>p.editorCandidates?.currentLimitCandidates),[
    {torqueIqValue:65,fieldIdValue:30},{torqueIqValue:65,fieldIdValue:30},{torqueIqValue:65,fieldIdValue:30},
  ]);
});

test('dashboard read candidates preserve display byte order and only known labels',()=>{
  const w=Array(256).fill(0);w[0]=0xfaaf;w[178]=1;w.splice(238,3,3,12,4);
  for(const base of [1,60,119]) {w[base+22]=0x0805;w[base+23]=0;}
  const result=survey({window:{register:0,bytes:Array.from(bytes(...w))}})!;
  assert.deepEqual(result.profiles.map(p=>p.editorCandidates?.displayCandidates),[
    {main:{code:8,label:'Speed (km/h)'},idle:{code:5,label:'Battery level'},alternating:{code:0,label:'Off'},alternatingSourceCode:0},
    {main:{code:8,label:'Speed (km/h)'},idle:{code:5,label:'Battery level'},alternating:{code:0,label:'Off'},alternatingSourceCode:0},
    {main:{code:8,label:'Speed (km/h)'},idle:{code:5,label:'Battery level'},alternating:{code:0,label:'Off'},alternatingSourceCode:0},
  ]);
  w[1+22]=0x120b;
  assert.deepEqual(survey({window:{register:0,bytes:Array.from(bytes(...w))}})?.profiles[0].editorCandidates?.displayCandidates.main,{code:18,label:null});
});

test('profile Boolean correlations enumerate ambiguities without assigning a setting name',()=>{
  const profiles=[Array(59).fill(0),Array(59).fill(0),Array(59).fill(0)];
  profiles[0][16]=1<<5; profiles[0][17]=1; profiles[0][33]=1<<6;
  const candidates=profileBooleanBitCandidates(profiles as [number[],number[],number[]],[true,false,false]);
  assert.deepEqual(candidates.map(({relativeOffset,bit})=>[relativeOffset,bit]),[[16,5],[17,0],[33,6]]);
  assert.throws(()=>profileBooleanBitCandidates(profiles as [number[],number[],number[]],[false,false,false]),/constant profile pattern/);
});

test('entry beep read candidates retain raw codes and reject unknown choices',()=>{
  const w=Array(256).fill(0);w[0]=0xfaaf;w[178]=1;w.splice(238,3,3,12,4);
  w[1+26]=2<<8; w[60+26]=3<<8; w[119+26]=1<<8;
  const decoded=survey({window:{register:0,bytes:Array.from(bytes(...w))}})!;
  assert.deepEqual(decoded.profiles.map(p=>[p.editorCandidates?.entrySoundCode,p.editorCandidates?.entryBeepTypeCandidate]),[[2,'Long'],[3,'Double'],[1,'Simple']]);
  w[1+26]=4<<8;
  assert.equal(survey({window:{register:0,bytes:Array.from(bytes(...w))}})?.profiles[0].editorCandidates?.entryBeepTypeCandidate,null);
});

test('riding-mode candidate builder emits valid standard UART writes without a sender',()=>{
  for(const [mode,expected] of [[0,'55aa04200375000063ff'],[1,'55aa04200375010062ff'],[2,'55aa04200375020061ff']] as const) {
    const packet=buildCandidateRidingModePacket(mode);
    assert.equal(Buffer.from(packet).toString('hex'),expected);
    assert.equal(validPlain(packet),true);
  }
  assert.throws(()=>buildCandidateRidingModePacket(3 as 0|1|2),/Drive \(0\), Eco \(1\), or Sport \(2\)/);
});

test('authenticated mode trial builder emits only allowlisted ordinary 0x75 values',()=>{
  assert.deepEqual([...buildRidingModeWriteBody(0)],[0x20,0x03,0x75,0,0]);
  assert.deepEqual([...buildRidingModeWriteBody(1)],[0x20,0x03,0x75,1,0]);
  assert.deepEqual([...buildRidingModeWriteBody(2)],[0x20,0x03,0x75,2,0]);
  assert.throws(()=>buildRidingModeWriteBody(3),/Drive \(0\), Eco \(1\), or Sport \(2\)/);
});

test('scalar profile candidates require matching observations and retain collisions',()=>{
  const profiles=[Array(59).fill(0),Array(59).fill(0),Array(59).fill(0)];
  profiles[0][16]=40 | (10 << 8);
  profiles[1][16]=30 | (5 << 8);
  profiles[2][16]=20 | (10 << 8);
  profiles[0][17]=40;
  profiles[1][17]=30;
  profiles[2][17]=20;
  const candidates=scalarWordCandidates(profiles.map((words,index)=>({words,value:[40,30,20][index]})),[1]);
  assert.deepEqual(candidates,[
    {relativeOffset:16,representation:'low-byte',multiplier:1},
    {relativeOffset:17,representation:'word',multiplier:1},
    {relativeOffset:17,representation:'low-byte',multiplier:1},
  ]);
  assert.deepEqual(scalarWordCandidates(profiles.map(words=>({words,value:30})),[1]),[]);
  assert.throws(()=>scalarWordCandidates([{words:profiles[0],value:40}]),/At least two/);
  assert.throws(()=>scalarWordCandidates(profiles.map(words=>({words,value:NaN}))),/finite/);
});

test('scalar candidates support global windows and signed word encodings',()=>{
  const first=Array(78).fill(0),second=Array(78).fill(0);
  first[64]=(-65)&0xffff;second[64]=(-60)&0xffff;
  assert.deepEqual(scalarWordCandidates([
    {words:first,value:-65},{words:second,value:-60},
  ],[1]),[
    {relativeOffset:64,representation:'signed-word',multiplier:1},
    {relativeOffset:64,representation:'signed-low-byte',multiplier:1},
  ]);
  assert.throws(()=>scalarWordCandidates([
    {words:first,value:-65},{words:second.slice(1),value:-60},
  ]),/equally sized/);
});

test('capture-level scalar analysis validates provenance, stationarity, identity and window completeness',()=>{
  const capture=(register:number,words:number[],firmwareBytes=[3,12,4])=>({
    provenance:'authenticated-vehicle-response',firmwareBytes,speedMetresPerSecond:0,
    blocks:{sample:{register,bytes:words.flatMap(value=>[value&255,value>>>8])}},
  });
  const before=Array(78).fill(0),after=Array(78).fill(0);before[69]=5;after[69]=6;
  assert.deepEqual(scalarCandidatesFromCaptures([
    {capture:capture(178,before),value:5},{capture:capture(178,after),value:6},
  ],178,78,[1]),[
    {relativeOffset:69,representation:'word',multiplier:1},
    {relativeOffset:69,representation:'low-byte',multiplier:1},
  ]);
  assert.throws(()=>scalarCandidatesFromCaptures([
    {capture:capture(178,before),value:5},{capture:capture(178,after,[3,12,5]),value:6},
  ],178,78,[1]),/Firmware identity differs/);
  const moving=capture(178,after);moving.speedMetresPerSecond=0.2;
  assert.throws(()=>scalarCandidatesFromCaptures([
    {capture:capture(178,before),value:5},{capture:moving,value:6},
  ],178,78,[1]),/stationary/);
  assert.throws(()=>scalarCandidatesFromCaptures([
    {capture:capture(178,before.slice(0,20)),value:5},{capture:capture(178,before.slice(0,20)),value:6},
  ],178,78,[1]),/complete requested word window/);
});

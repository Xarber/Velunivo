import assert from 'node:assert/strict';
import test from 'node:test';
import {compareCaptures, type VehicleCapture} from '../scripts/m365-inspection/captureDiff';

function capture(change?: {address:number; value:number}): VehicleCapture {
  const words = Array(256).fill(0); words[0] = 0xfaaf; words[140] = 0xe2; words[178] = 3; words[238] = 3; words[239] = 12; words[240] = 4;
  if (change) words[change.address] = change.value;
  const blocks: Record<string, {register:number; bytes:number[]}> = {};
  for (let start=0; start<256; start+=16) blocks[`w${start}`] = {register:start, bytes:words.slice(start,start+16).flatMap((word:number)=>[word&255,word>>>8])};
  return {provenance:'authenticated-vehicle-response', firmwareBytes:[85,81], speedMetresPerSecond:0,
    ridingMode:{rawWord:1}, configuration:{versionCandidate:'3.12.4'}, blocks};
}

test('capture comparison reports exact changed words, profile offset, mask and mode independently', () => {
  const result = compareCaptures(capture(), capture({address:140,value:0x00ea}));
  assert.deepEqual(result.configurationChanges, [{address:140,scope:'profile-3',offset:21,before:0xe2,after:0xea,xor:0x08,changedBits:[3]}]);
  assert.deepEqual(result.ordinaryMode, {before:1,after:1,changed:false});
});

test('capture comparison rejects incomplete, contradictory, moving and cross-firmware observations', () => {
  const partial = capture(); partial.blocks = {first:partial.blocks!.w0!};
  assert.throws(() => compareCaptures(partial,capture()), /full validated/);
  const conflicting = capture(); conflicting.blocks!.bad = {register:0,bytes:[0,0]};
  assert.throws(() => compareCaptures(conflicting,capture()), /disagree/);
  const moving = capture(); moving.speedMetresPerSecond=.2;
  assert.throws(() => compareCaptures(moving,capture()), /stationary/);
  const otherFirmware = capture(); otherFirmware.firmwareBytes=[1,2];
  assert.throws(() => compareCaptures(capture(),otherFirmware), /Firmware identity/);
});

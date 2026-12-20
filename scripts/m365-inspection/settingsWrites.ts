// SPDX-License-Identifier: AGPL-3.0-only
// Candidate-specific test helpers for mappings already confirmed by full readback.
// This module only builds one 0x32 word request; it never sends Bluetooth traffic.
import {PRO2_SHFW_3124_LAYOUT as layout} from '../../src/bluetooth/plugins/pro2ShfwLayout';

export type VerifiedWrite =
  | {field:'activeProfile'; value:1|2|3}
  | {field:'normalShutdownMinutes'; value:number}
  | {field:'lockedShutdownMinutes'; value:number}
  | {field:'wheelSizeInches'; value:number}
  | {field:'alwaysOnHeadlight'; profile:1|2|3; value:boolean};

function exactInteger(value:number, min:number, max:number, step=1, scale=1) {
  const scaled=Math.round(value*scale), scaledMin=Math.round(min*scale), scaledMax=Math.round(max*scale), scaledStep=Math.round(step*scale);
  if (!Number.isFinite(value) || Math.abs(value*scale-scaled)>1e-8 || scaled < scaledMin || scaled > scaledMax || (scaled-scaledMin) % scaledStep !== 0) {
    throw new Error('Value is outside the verified setting range');
  }
}

/** Build a single SHFW word write from an independently read current word. */
export function buildVerifiedWrite(write:VerifiedWrite, currentWord:number):Uint8Array {
  if (!Number.isInteger(currentWord) || currentWord < 0 || currentWord > 0xffff) throw new Error('Current word must be a 16-bit value');
  let register:number, nextWord:number;
  switch (write.field) {
    case 'activeProfile':
      if (![1,2,3].includes(write.value)) throw new Error('Active profile must be 1, 2 or 3');
      register=layout.global.activeProfile.address; nextWord=write.value; break;
    case 'normalShutdownMinutes':
      exactInteger(write.value,layout.global.normalShutdownMinutes.min,layout.global.normalShutdownMinutes.max,layout.global.normalShutdownMinutes.step);
      register=layout.global.normalShutdownMinutes.address; nextWord=write.value; break;
    case 'lockedShutdownMinutes':
      if (write.value === layout.global.lockedShutdownMinutes.offValue) {register=layout.global.lockedShutdownMinutes.address; nextWord=layout.global.lockedShutdownMinutes.offValue; break;}
      exactInteger(write.value,layout.global.lockedShutdownMinutes.min+layout.global.lockedShutdownMinutes.step,
        layout.global.lockedShutdownMinutes.max,layout.global.lockedShutdownMinutes.step);
      register=layout.global.lockedShutdownMinutes.address; nextWord=write.value; break;
    case 'wheelSizeInches':
      exactInteger(write.value,layout.global.wheelSizeInches.min,layout.global.wheelSizeInches.max,
        layout.global.wheelSizeInches.step,layout.global.wheelSizeInches.rawPerInch);
      register=layout.global.wheelSizeInches.address; nextWord=Math.round(write.value * layout.global.wheelSizeInches.rawPerInch); break;
    case 'alwaysOnHeadlight': {
      register=layout.profiles.baseAddresses[write.profile-1]+layout.profiles.alwaysOnHeadlight.relativeWord;
      if (!Number.isInteger(register) || typeof write.value !== 'boolean') throw new Error('Profile and light value are invalid');
      nextWord=write.value ? currentWord | layout.profiles.alwaysOnHeadlight.mask : currentWord & ~layout.profiles.alwaysOnHeadlight.mask;
      break;
    }
    default: throw new Error('Setting has no verified write mapping');
  }
  return Uint8Array.of(0x20,0x32,register,nextWord & 0xff,nextWord >>> 8);
}


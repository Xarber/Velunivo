// SPDX-License-Identifier: AGPL-3.0-only
// Candidate-specific test helpers for mappings already confirmed by full readback.
// This module only builds one 0x32 word request; it never sends Bluetooth traffic.

export type VerifiedWrite =
  | {field:'activeProfile'; value:1|2|3}
  | {field:'normalShutdownMinutes'; value:number}
  | {field:'lockedShutdownMinutes'; value:number}
  | {field:'wheelSizeInches'; value:number}
  | {field:'alwaysOnHeadlight'; profile:1|2|3; value:boolean};

const profileLightAddresses = Object.freeze({1:22, 2:81, 3:140});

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
      register=0xb2; nextWord=write.value; break;
    case 'normalShutdownMinutes':
      exactInteger(write.value,0,30);
      register=0xf7; nextWord=write.value; break;
    case 'lockedShutdownMinutes':
      if (write.value === 0) {register=0xf8; nextWord=0; break;}
      exactInteger(write.value,10,300,10);
      register=0xf8; nextWord=write.value; break;
    case 'wheelSizeInches':
      exactInteger(write.value,5,20,0.1,10);
      register=0xf9; nextWord=Math.round(write.value * 10); break;
    case 'alwaysOnHeadlight': {
      register=profileLightAddresses[write.profile];
      if (!Number.isInteger(register) || typeof write.value !== 'boolean') throw new Error('Profile and light value are invalid');
      nextWord=write.value ? currentWord | 0x0004 : currentWord & ~0x0004;
      break;
    }
    default: throw new Error('Setting has no verified write mapping');
  }
  return Uint8Array.of(0x20,0x32,register,nextWord & 0xff,nextWord >>> 8);
}


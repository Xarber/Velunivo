// SPDX-License-Identifier: AGPL-3.0-only
// Independent evidence utility: compare owner-supplied captures without BLE access.
import type {ConfigBlock} from '../../src/bluetooth/plugins/pro2Diagnostics';

export interface VehicleCapture {
  provenance?: unknown;
  firmwareBytes?: unknown;
  speedMetresPerSecond?: unknown;
  ridingMode?: {rawWord?: unknown} | null;
  blocks?: Record<string, ConfigBlock>;
  configuration?: {versionCandidate?: unknown} | null;
}

export interface WordChange {
  address: number;
  scope: 'profile-1' | 'profile-2' | 'profile-3' | 'global';
  offset: number | null;
  before: number;
  after: number;
  xor: number;
  changedBits: number[];
}

function wordsFrom(capture: VehicleCapture): number[] {
  if (capture.provenance !== 'authenticated-vehicle-response' || !Array.isArray(capture.firmwareBytes) ||
      !capture.configuration || typeof capture.configuration.versionCandidate !== 'string' ||
      !capture.blocks || typeof capture.blocks !== 'object') throw new Error('Expected an authenticated complete vehicle capture');
  if (typeof capture.speedMetresPerSecond !== 'number' || capture.speedMetresPerSecond < 0 || capture.speedMetresPerSecond > 0.15) {
    throw new Error('Capture is missing a valid stationary speed sample');
  }
  const words: (number | undefined)[] = Array(256).fill(undefined);
  for (const block of Object.values(capture.blocks)) {
    if (!block || !Number.isInteger(block.register) || block.register < 0 || block.register > 255 ||
        !Array.isArray(block.bytes) || block.bytes.length === 0 || block.bytes.length % 2 || block.register + block.bytes.length / 2 > 256 ||
        block.bytes.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)) throw new Error('Capture contains an invalid configuration block');
    for (let i = 0; i < block.bytes.length; i += 2) {
      const address = block.register + i / 2;
      const value = block.bytes[i] | (block.bytes[i + 1] << 8);
      if (words[address] !== undefined && words[address] !== value) throw new Error(`Overlapping reads disagree at word ${address}`);
      words[address] = value;
    }
  }
  if (words.some(value => value === undefined) || words[0] !== 0xfaaf) throw new Error('Capture does not cover the full validated SHFW word window');
  const complete = words as number[];
  if ([complete[238],complete[239],complete[240]].join('.') !== capture.configuration.versionCandidate) {
    throw new Error('Declared SHFW version disagrees with the raw version words');
  }
  return complete;
}

function scope(address: number): Pick<WordChange, 'scope' | 'offset'> {
  if (address >= 1 && address <= 59) return {scope:'profile-1', offset:address - 1};
  if (address >= 60 && address <= 118) return {scope:'profile-2', offset:address - 60};
  if (address >= 119 && address <= 177) return {scope:'profile-3', offset:address - 119};
  return {scope:'global', offset:null};
}

export function compareCaptures(before: VehicleCapture, after: VehicleCapture) {
  const left = wordsFrom(before), right = wordsFrom(after);
  if (JSON.stringify(before.firmwareBytes) !== JSON.stringify(after.firmwareBytes) ||
      before.configuration?.versionCandidate !== after.configuration?.versionCandidate) throw new Error('Firmware identity differs between captures');
  const changes: WordChange[] = [];
  for (let address = 0; address < 256; address++) {
    if (left[address] === right[address]) continue;
    const xor = left[address] ^ right[address];
    changes.push({address, ...scope(address), before:left[address], after:right[address], xor,
      changedBits:Array.from({length:16}, (_, bit) => bit).filter(bit => Boolean(xor & (1 << bit)))});
  }
  const modeBefore = typeof before.ridingMode?.rawWord === 'number' ? before.ridingMode.rawWord : null;
  const modeAfter = typeof after.ridingMode?.rawWord === 'number' ? after.ridingMode.rawWord : null;
  return {provenance:'derived-capture-comparison' as const, firmwareBytes:before.firmwareBytes,
    versionCandidate:before.configuration?.versionCandidate, configurationChanges:changes,
    ordinaryMode:{before:modeBefore, after:modeAfter, changed:modeBefore !== modeAfter}};
}

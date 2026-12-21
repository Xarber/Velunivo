// SPDX-License-Identifier: AGPL-3.0-only
// Pro 2 diagnostic data only. No configuration or firmware operations.
import {PRO2_SHFW_3124_LAYOUT as layout} from './pro2ShfwLayout';
const word = (bytes: Uint8Array, offset: number) => bytes[offset] | (bytes[offset + 1] << 8);
const valid = (value: number, min: number, max: number) => value >= min && value <= max ? value : null;

export function cellSummary(bytes: Uint8Array) {
  if (bytes.length !== 20) return null;
  const cells = Array.from({length: 10}, (_, i) => word(bytes, i * 2));
  if (cells.some(v => v === 0 || v === 65535)) return null;
  const min = Math.min(...cells), max = Math.max(...cells);
  const mean = cells.reduce((a, b) => a + b) / 10;
  // Integer arithmetic through the subtraction avoids rounding individual readings.
  const differences = cells.map(v => (10 * v - Math.round(mean * 10)) / 10);
  return {
    groups: cells.map((mV, i) => ({group: i + 1, mV, deltaMV: differences[i], lowest: mV === min, highest: mV === max})),
    calculated: {averageMV: mean, spreadMV: max - min,
      meanAbsoluteDeviationMV: Math.round(differences.reduce((sum, d) => sum + Math.abs(d), 0) * 10) / 100,
      worstDeviationMV: Math.max(...differences.map(Math.abs))},
  };
}

export const batteryReads = Object.freeze({
  status: Object.freeze([0x30, 2] as const),
  pack: Object.freeze([0x31, 10] as const),
  cells: Object.freeze([0x40, 20] as const),
  specification: Object.freeze([0x17, 6] as const),
  usage: Object.freeze([0x1b, 4] as const),
});
export type BatteryRead = keyof typeof batteryReads;

export function decodeBattery(name: BatteryRead, data: Uint8Array) {
  if (!Object.hasOwn(batteryReads, name) || data.length !== batteryReads[name][1] || data.every(b => b === 255)) return null;
  const first = word(data, 0);
  switch (name) {
    case 'status': return {charging: Boolean(first & 0x40)};
    case 'pack': return {
      remainingEstimateMAh: valid(first, 0, 65534), percent: valid(word(data, 2), 0, 100),
      currentA: new DataView(data.buffer, data.byteOffset, data.byteLength).getInt16(4, true) / 100,
      voltageV: valid(word(data, 6), 1, 65534) === null ? null : word(data, 6) / 100,
      temperaturesC: [data[8], data[9]].map(v => v === 255 ? null : v - 20),
    };
    case 'cells': return cellSummary(data);
    case 'specification': return {firmwareWord: first, designMAh: valid(word(data, 2), 1, 65534), fullMAh: valid(word(data, 4), 1, 65534)};
    case 'usage': return {cycles: valid(first, 0, 65534), chargingSessions: valid(word(data, 2), 0, 65534)};
  }
}

export type ConfigBlock = {register: number; bytes: number[]};
export function survey(blocks: Record<string, ConfigBlock>) {
  const words: number[] = [];
  for (const {register, bytes} of Object.values(blocks)) {
    if (!Number.isInteger(register) || register < 0 || bytes.length % 2 || register + bytes.length / 2 > 256 ||
        bytes.some(b => !Number.isInteger(b) || b < 0 || b > 255)) return null;
    for (let i = 0; i < bytes.length; i += 2) {
      const index = register + i / 2, value = bytes[i] | (bytes[i + 1] << 8);
      if (words[index] !== undefined && words[index] !== value) return null;
      words[index] = value;
    }
  }
  if (Object.keys(words).length !== layout.wordCount || words[0] !== 0xfaaf) return null;
  const profile = valid(words[layout.global.activeProfile.address], 1, 3),
    normal = valid(words[layout.global.normalShutdownMinutes.address], layout.global.normalShutdownMinutes.min, layout.global.normalShutdownMinutes.max),
    locked = valid(words[layout.global.lockedShutdownMinutes.address], layout.global.lockedShutdownMinutes.min, layout.global.lockedShutdownMinutes.max);
  if (!profile || normal === null || locked === null || locked % 10) return null;
  const versionCandidate = words.slice(238, 241).join('.');
  // Only expose these hypotheses on the observed December layout.
  const december = versionCandidate === layout.firmwareVersion;
  return {
    provenance: 'candidate mapping; firmware-specific verification incomplete', versionCandidate,
    // Preserve the complete observed 8-bit SHFW word-address window. These
    // values are raw little-endian words; unknown addresses intentionally have
    // no inferred setting names or write semantics.
    rawWordMap: Object.fromEntries(words.map((value, address) => [address, value])),
    globalCandidates: december ? {
      wheelInches: words[layout.global.wheelSizeInches.address] / layout.global.wheelSizeInches.rawPerInch,
      tailLightPercent: words[layout.global.tailLightPercent.address],
      throttleEndpoints: [words[layout.global.throttleEndpoints.address] & 255, words[layout.global.throttleEndpoints.address] >>> 8],
      brakeEndpoints: [words[layout.global.brakeEndpoints.address] & 255, words[layout.global.brakeEndpoints.address] >>> 8],
      controlGains: [words[layout.global.controlGains.addresses[1]] & 255, words[layout.global.controlGains.addresses[1]] >>> 8, words[layout.global.controlGains.addresses[0]] & 255],
    } : null,
    activeProfile: profile, normalMinutes: normal, lockedMinutes: locked,
    profiles: layout.profiles.baseAddresses.map((start, i) => ({profile: i + 1,
      alwaysOnHeadlight: Boolean(words[start + layout.profiles.alwaysOnHeadlight.relativeWord] & layout.profiles.alwaysOnHeadlight.mask),
      editorCandidates: december ? editorCandidates(words.slice(start, start + layout.profiles.wordCount)) : null,
      rawWords: words.slice(start, start + layout.profiles.wordCount)})),
    globalWords: words.slice(layout.global.activeProfile.address),
  };
}

// Cross-sectional correlations only. Values that did not vary across the
// three profiles cannot independently identify the encoding or scale.
function editorCandidates(words: number[]) {
  const candidates=layout.profileCandidates;
  const displayLabel=(code:number)=>candidates.display.knownLabels[code as keyof typeof candidates.display.knownLabels]??null;
  const mode = (settings:{speedLimit:{relativeWord:number};smoothness:{relativeWord:number;rawMultiplier:number};maxPower:{relativeWord:number;rawMultiplier:number}}) => ({
    speedLimitKmh: words[settings.speedLimit.relativeWord] & 255,
    smoothnessMA: (words[settings.smoothness.relativeWord] >>> 8) * settings.smoothness.rawMultiplier,
    maxPowerA: words[settings.maxPower.relativeWord] / settings.maxPower.rawMultiplier,
  });
  const entrySoundCode=words[candidates.entryBeep.relativeWord] >>> 8;
  const mainIdleWord=words[candidates.display.mainAndIdle.relativeWord];
  const alternatingWord=words[candidates.display.alternating.relativeWord];
  const brakingWord=words[candidates.braking.minimumSpeed.relativeWord];
  const currentLimitWord=words[candidates.currentLimits.torqueIq.relativeWord];
  return {
    sports: {...mode(candidates.sports), boostPercent: words[candidates.sports.accelerationBoost.relativeWord] >>> 8},
    drive: mode(candidates.drive),
    eco: mode(candidates.eco),
    entrySoundCode,
    entryBeepTypeCandidate: candidates.entryBeep.labels[entrySoundCode as keyof typeof candidates.entryBeep.labels] ?? null,
    displayCandidates:{
      main:{code:mainIdleWord>>>8,label:displayLabel(mainIdleWord>>>8)},
      idle:{code:mainIdleWord&255,label:displayLabel(mainIdleWord&255)},
      alternating:{code:alternatingWord&255,label:displayLabel(alternatingWord&255)},
      alternatingSourceCode:alternatingWord>>>8,
    },
    brakingCandidates:{minimumSpeedValue:brakingWord&255,overshootCurrentValue:brakingWord>>>8},
    currentLimitCandidates:{torqueIqValue:currentLimitWord>>>8,fieldIdValue:currentLimitWord&255},
  };
}

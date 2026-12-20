// SPDX-License-Identifier: AGPL-3.0-only
// Offline comparison only. Matches saved Utility values to caller-supplied raw profile words.

export type ScalarRepresentation = 'word' | 'signed-word' | 'low-byte' | 'high-byte' | 'signed-low-byte' | 'signed-high-byte';
export interface ScalarObservation {
  /** Same-sized raw word window in every observation (59 profile words or a global range). */
  words: readonly number[];
  /** Displayed Utility value for this same profile/mode and control. */
  value: number;
}
export interface ScalarCandidate {
  relativeOffset: number;
  representation: ScalarRepresentation;
  multiplier: number;
}

/**
 * Return every exact cross-observation match in any same-sized word window. A match is only a correlation:
 * coincidental equal values are common, so candidates must not become write mappings.
 */
export function scalarWordCandidates(
  observations: readonly ScalarObservation[],
  multipliers: readonly number[] = [1, 10, 100, 1000],
): ScalarCandidate[] {
  if (observations.length < 2) throw new Error('At least two observations are required');
  if (!multipliers.length || multipliers.some(value => !Number.isSafeInteger(value) || value <= 0)) {
    throw new Error('Multipliers must be positive safe integers');
  }
  const windowLength=observations[0].words.length;
  if (!windowLength) throw new Error('Observation windows cannot be empty');
  for (const observation of observations) {
    if (observation.words.length !== windowLength || observation.words.some(word => !Number.isInteger(word) || word < 0 || word > 65535)) {
      throw new Error('Observations must contain equally sized valid 16-bit word windows');
    }
    if (!Number.isFinite(observation.value)) throw new Error('Displayed values must be finite numbers');
  }
  if (observations.every(observation => observation.value === observations[0].value)) return [];

  const candidates: ScalarCandidate[] = [];
  for (let relativeOffset = 0; relativeOffset < windowLength; relativeOffset++) {
    for (const representation of ['word', 'signed-word', 'low-byte', 'high-byte', 'signed-low-byte', 'signed-high-byte'] as const) {
      for (const multiplier of multipliers) {
        const matches = observations.every(({words, value}) => {
          const expected = value * multiplier;
          if (!Number.isSafeInteger(expected)) return false;
          const raw = words[relativeOffset];
          if (representation === 'word') return expected >= 0 && expected <= 65535 && raw === expected;
          if (representation === 'signed-word') return observations.some(item=>item.value<0) && expected >= -32768 && expected <= 32767 && raw === (expected & 0xffff);
          if (representation === 'signed-low-byte' || representation === 'signed-high-byte') {
            if (!observations.some(item=>item.value<0) || expected < -128 || expected > 127) return false;
            const byte=representation === 'signed-low-byte' ? raw & 255 : raw >>> 8;
            return byte === (expected & 255);
          }
          if (expected < 0 || expected > 255) return false;
          return representation === 'low-byte' ? (raw & 255) === expected : (raw >>> 8) === expected;
        });
        if (matches) candidates.push({relativeOffset, representation, multiplier});
      }
    }
  }
  return candidates;
}

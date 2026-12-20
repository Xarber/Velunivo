// SPDX-License-Identifier: AGPL-3.0-only
// Offline comparison only. Matches saved Utility values to caller-supplied raw profile words.

export type ScalarRepresentation = 'word' | 'low-byte' | 'high-byte';
export interface ScalarObservation {
  /** One complete 59-word raw profile slice. */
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
 * Return every exact cross-observation match. A match is only a correlation:
 * coincidental equal values are common, so candidates must not become write mappings.
 */
export function profileScalarCandidates(
  observations: readonly ScalarObservation[],
  multipliers: readonly number[] = [1, 10, 100, 1000],
): ScalarCandidate[] {
  if (observations.length < 2) throw new Error('At least two independent profile observations are required');
  if (!multipliers.length || multipliers.some(value => !Number.isSafeInteger(value) || value <= 0)) {
    throw new Error('Multipliers must be positive safe integers');
  }
  for (const observation of observations) {
    if (observation.words.length !== 59 || observation.words.some(word => !Number.isInteger(word) || word < 0 || word > 65535)) {
      throw new Error('Each observation must contain exactly 59 valid profile words');
    }
    if (!Number.isFinite(observation.value)) throw new Error('Displayed values must be finite numbers');
  }
  if (observations.every(observation => observation.value === observations[0].value)) return [];

  const candidates: ScalarCandidate[] = [];
  for (let relativeOffset = 0; relativeOffset < 59; relativeOffset++) {
    for (const representation of ['word', 'low-byte', 'high-byte'] as const) {
      for (const multiplier of multipliers) {
        const matches = observations.every(({words, value}) => {
          const expected = value * multiplier;
          if (!Number.isSafeInteger(expected)) return false;
          const raw = words[relativeOffset];
          if (representation === 'word') return raw === expected;
          if (expected > 255) return false;
          return representation === 'low-byte' ? (raw & 255) === expected : (raw >>> 8) === expected;
        });
        if (matches) candidates.push({relativeOffset, representation, multiplier});
      }
    }
  }
  return candidates;
}

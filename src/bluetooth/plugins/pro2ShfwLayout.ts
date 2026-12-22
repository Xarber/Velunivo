// SPDX-License-Identifier: AGPL-3.0-only
// Only the settings covered by the Pro 2 handoff belong in the production plugin.
import type {BLEDeviceInfo} from '../types';

export const PROFILES = [1, 2, 3] as const;
export type ProfileNumber = typeof PROFILES[number];
export const MODES = ['Sport', 'Drive', 'Eco'] as const;
export type SpeedMode = typeof MODES[number];
export type Limits = Readonly<Record<SpeedMode, number>>;
export const profileNumber = (n: unknown): n is ProfileNumber => n === 1 || n === 2 || n === 3;

const bases = [1, 60, 119] as const;
export const SHFW = {
  signature: 0xfaaf,
  version: '3.12.4',
  versionWord: 238,
  active: 178,
  wheel: 249,
  alwaysOn: 4,
  lights: (profile: ProfileNumber) => bases[profile - 1] + 21,
  limit: (profile: ProfileNumber, mode: SpeedMode) => bases[profile - 1] + 16 + MODES.indexOf(mode),
} as const;

// The captures establish specific stored caps, not an unrestricted byte range.
// A zero or sentinel value must never turn this control into a limiter bypass.
export const OBSERVED_CAPS = [5, 6, 9, 10, 19, 20, 22, 23, 29, 30, 39, 40] as const;
export function confirmedCaps(limits: readonly Limits[]): number[] {
  const values = new Set<number>(OBSERVED_CAPS);
  for (const profile of limits) {
    for (const value of Object.values(profile)) {
      if (Number.isInteger(value) && value >= OBSERVED_CAPS[0] && value <= OBSERVED_CAPS[OBSERVED_CAPS.length - 1]) values.add(value);
    }
  }
  return [...values].sort((a,b) => a - b);
}

export function validDiameter(value: number) {
  return Number.isInteger(value * 10) && value >= 5 && value <= 20;
}

export function isPro2(device: BLEDeviceInfo, serial: string) {
  const m = device.manufacturerData;
  // The GATT chooser does not expose advertisement data. Require a verified
  // controller serial prefix there. Do not trust a display name or a conflicting model.
  if (!m) return /^(26354|30371)\//.test(serial);
  return m[0] === 0x4e && ((m[1] === 0x42 && m[2] === 0x28) ||
    (m[1] === 0x43 && m[2] === 0 && m[3] === 0x28));
}

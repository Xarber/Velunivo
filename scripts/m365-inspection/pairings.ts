// SPDX-License-Identifier: AGPL-3.0-only
const PAIRING_STORAGE_KEY = 'velunivo.pro2.local-pairings.v1';

export type PairingCredentials = Record<string, string>;

export function parseSavedPairings(serialized: string | null): Map<string, PairingCredentials> {
  if (!serialized) return new Map();
  try {
    const stored: unknown = JSON.parse(serialized);
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return new Map();
    return new Map(Object.entries(stored).flatMap(([deviceId, value]) => {
      if (!deviceId || !value || typeof value !== 'object' || Array.isArray(value)) return [];
      const miToken = (value as Record<string, unknown>).miToken;
      return typeof miToken === 'string' && /^[0-9a-f]{24}$/i.test(miToken) ? [[deviceId, {miToken}]] : [];
    }));
  } catch { return new Map(); }
}

export function savedPairingsJSON(credentials: Map<string, PairingCredentials>): string {
  return JSON.stringify(Object.fromEntries(credentials));
}

export function pairingStorageKey(): string { return PAIRING_STORAGE_KEY; }

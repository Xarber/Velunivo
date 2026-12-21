// SPDX-License-Identifier: AGPL-3.0-only
// Candidate interpretations of older M365 BMS fields; not verified for every firmware.
export function batteryHealthCandidate(raw: number): number | null {
  return Number.isInteger(raw) && raw >= 0 && raw <= 100 ? raw : null;
}
export function balancingGroupsCandidate(raw: number): number[] | null {
  if (!Number.isInteger(raw) || raw < 0 || raw > 0x3ff) return null;
  return Array.from({length:10},(_,i)=>i+1).filter(group=>Boolean(raw & (1 << (group-1))));
}

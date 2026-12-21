// SPDX-License-Identifier: AGPL-3.0-only
// Research-only interpretation of the older M365 documented BMS date word.
export function batteryDateCandidate(raw: number): string | null {
  if (!Number.isInteger(raw) || raw <= 0 || raw >= 0xffff) return null;
  const year = 2000 + (raw >>> 9), month = (raw >>> 5) & 15, day = raw & 31;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${year.toString().padStart(4,'0')}-${month.toString().padStart(2,'0')}-${day.toString().padStart(2,'0')}`;
}

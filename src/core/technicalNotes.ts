// SPDX-License-Identifier: AGPL-3.0-only
// This module is requested only after the Developer Mode check.
import history from './developerReleaseNotes.json';

export type TechnicalChange = {sha: string; title: string; body?: string; releaseCommit?: string};
export function technicalNotes(version: string): readonly TechnicalChange[] {
  if (!Object.hasOwn(history, version)) return [];
  const entries = (history as Record<string, TechnicalChange[]>)[version];
  return Array.isArray(entries) ? entries : [];
}

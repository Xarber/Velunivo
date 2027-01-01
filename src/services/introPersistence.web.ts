// SPDX-License-Identifier: AGPL-3.0-only
import {acknowledgeIntroduction as save, type IntroductionKind} from '../core/firstRun';
import {readStartupData as read} from '../core/startupData';

const key = 'velunivo:pending-introduction';
const maxAge = 120_000;

function forget(value: string) {
  try {
    if (sessionStorage.getItem(key) === value) sessionStorage.removeItem(key);
  } catch { /* IndexedDB is independent of tab storage. */ }
}

/** Leave a tab-local receipt only until the durable write commits. An immediate
 * navigation can discard the document between the read and write transactions. */
export async function acknowledgeIntroduction(
  storage: Parameters<typeof save>[0], kind: IntroductionKind, version: string
) {
  const receipt = JSON.stringify({kind, version, at: Date.now()});
  try { sessionStorage.setItem(key, receipt); } catch { /* Continue without the receipt. */ }
  await save(storage, kind, version);
  forget(receipt);
}

function pending() {
  let value: string | null = null;
  try {
    value = sessionStorage.getItem(key);
    if (!value) return;
    const {kind, version, at} = JSON.parse(value);
    const age = Date.now() - at;
    if ((kind === 'welcome' || kind === 'news') && typeof version === 'string' &&
        /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) && Number.isSafeInteger(at) && age >= 0 && age < maxAge) {
      return {value, kind: kind as IntroductionKind, version};
    }
  } catch { /* A damaged or unavailable receipt never blocks startup. */ }
  if (value) forget(value);
}

export async function readStartupData(storage: Parameters<typeof read>[0] & Parameters<typeof save>[0]) {
  const data = await read(storage);
  const receipt = pending();
  if (!receipt) return data;
  const {kind, version, value} = receipt;
  const {launch} = data;
  // An explicit reset wins over an unfinished dismissal. Opening the tour
  // without pressing Skip or completing it never produces a receipt.
  if (data.markWelcomePending || (launch.seen.includes(version) && (kind === 'news' || launch.welcomed))) {
    forget(value);
    return data;
  }
  if (kind === 'welcome') launch.welcomed = true;
  if (!launch.seen.includes(version)) launch.seen = [...launch.seen.slice(-99), version];
  // Reuse the normal bounded merge. Don't block the link on slow or full storage.
  void save(storage, kind, version).then(() => forget(value)).catch(() => {});
  return data;
}

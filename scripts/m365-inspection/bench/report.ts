// SPDX-License-Identifier: AGPL-3.0-only
// Only open inspector exports explicitly picked by the Mac owner. All
// comparisons are recomputed from the individual validated words.
import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {basename} from 'node:path';
import {survey, type ConfigBlock} from '../../../src/bluetooth/plugins/pro2Diagnostics';
import {inspectionReads} from '../protocol';

export const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export const answerMs = 120000;
const maxBytes = 256 * 1024;
type Entry = Record<string, unknown>;
export type Snapshot = {
  session: string;
  order: number;
  at: number;
  finished: number;
  words: number[];
  mode: number;
  preference: number;
  status: number;
  firmware: string;
};
function requireValid(value: unknown): asserts value {
  if (!value) throw new Error('incomplete or inconsistent stationary survey');
}
function entry(v: unknown) {
  requireValid(v && typeof v === 'object' && !Array.isArray(v));
  return v as Entry;
}
function number(v: unknown, max: number) {
  requireValid(typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max);
  return v;
}
export async function selectedFile(path: string, signal: AbortSignal) {
  requireValid(/^velunivo-readonly-\d{13}(?: \(\d{1,4}\))?\.json$/.test(basename(path)));
  signal.throwIfAborted();
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    requireValid(
      stat.isFile() && stat.uid === process.getuid?.() && stat.size > 0 && stat.size <= maxBytes
    );
    const bytes = Buffer.alloc(stat.size + 1);
    const {bytesRead} = await file.read(bytes, 0, bytes.length, 0);
    requireValid(bytesRead === stat.size);
    signal.throwIfAborted();
    return JSON.parse(bytes.toString('utf8', 0, bytesRead)) as unknown;
  } finally {
    await file.close();
  }
}

export function snapshot(input: unknown, start: number, end: number, previous?: Snapshot): Snapshot {
  const v = entry(input);
  requireValid(
    v.schema === 1 &&
      v.probeRevision === 'readonly-shfw-7' &&
      v.provenance === 'authenticated-vehicle-response'
  );
  requireValid(typeof v.captureSession === 'string' && uuid.test(v.captureSession));
  const order = number(v.captureOrder, Number.MAX_SAFE_INTEGER);
  requireValid(
    order > 0 && v.speedMetresPerSecond === 0 && Array.isArray(v.failures) && v.failures.length === 0
  );
  const moment = (time: unknown) => {
    requireValid(typeof time === 'string');
    const t = Date.parse(time);
    requireValid(t >= start && t <= end && end - start <= answerMs);
    return t;
  };
  const at = moment(v.capturedAt);
  let finished = at;
  const word = (v: unknown) => {
    const row = entry(v);
    requireValid(moment(row.capturedAt) <= at);
    return number(row.rawWord, 65535);
  };
  const mode = word(v.ridingMode),
    status = word(v.controllerStatus),
    preference = word(v.lightPreference);
  const source = entry(v.blocks),
    blocks: Record<string, ConfigBlock> = {};
  requireValid(mode <= 2 && Object.keys(source).length === Object.keys(inspectionReads).length);
  for (const [name, read] of Object.entries(inspectionReads)) {
    const block = entry(source[name]);
    requireValid(
      block.register === read.register && Array.isArray(block.bytes) && block.bytes.length === read.length
    );
    const time = moment(block.capturedAt);
    requireValid(time >= at);
    finished = Math.max(finished, time);
    blocks[name] = {register: read.register, bytes: block.bytes.map((b) => number(b, 255))};
  }
  const layout = survey(blocks);
  requireValid(layout && ['3.12.2', '3.12.4'].includes(layout.versionCandidate));
  requireValid(Array.isArray(v.firmwareBytes) && v.firmwareBytes.length === 2);
  const firmware = layout.versionCandidate + '-' + v.firmwareBytes.map((b) => number(b, 255)).join('.');
  if (previous)
    requireValid(
      previous.session === v.captureSession &&
        order > previous.order &&
        at > previous.finished &&
        previous.firmware === firmware
    );
  return {
    session: v.captureSession,
    at,
    order,
    finished,
    mode,
    status,
    preference,
    firmware,
    words: [0xfaaf, ...layout.profiles.flatMap((p) => p.rawWords), ...layout.globalWords],
  };
}

export function compare(before: Snapshot, after: Snapshot) {
  const words = before.words.flatMap((v, i) =>
    v === after.words[i] ? [] : [{index: i, before: v, after: after.words[i]}]
  );
  const stable = words.length === 0 && before.mode === after.mode && before.preference === after.preference;
  const local = {
    words,
    mode: [before.mode, after.mode],
    preference: [before.preference, after.preference],
    status: [before.status, after.status],
  };
  // Neither raw configuration words nor hashes of the user's settings travel through the relay.
  const share = {
    matched: 256 - words.length,
    changed: words.map((x) => x.index),
    sameMode: before.mode === after.mode,
    samePreference: before.preference === after.preference,
    sameStatus: before.status === after.status,
    unchanged: stable && before.status === after.status,
  };
  return {local, share};
}

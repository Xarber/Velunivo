// SPDX-License-Identifier: AGPL-3.0-only
import {randomUUID} from 'node:crypto';
import {answerMs, compare, selectedFile, snapshot, type Snapshot} from './report';

export const steps = {
  compare: ['before', 'after'],
  lamps: ['off', 'on', 'restored'],
} as const;
export type Trial = keyof typeof steps;
export type Phase = 'ready' | (typeof steps)[Trial][number];
export type Question = {id: string; trial: Trial; phase: Phase; mode: number; expiresAt: number};
export type Answer = {
  id: string;
  action: 'ready' | 'cancel' | 'stop' | 'timeout' | 'no' | 'file';
  path?: string;
};
export type Ask = (q: Question, signal: AbortSignal) => Promise<Answer>;
export type Audit = (event: object) => Promise<void>;
export function isTrial(value: unknown): value is Trial {
  return typeof value === 'string' && Object.hasOwn(steps, value);
}
export type Event = {
  run: string;
  state: string;
  step?: Phase;
  request?: string;
  expiresAt?: number;
  reports?: ReturnType<typeof compare>['share'][];
};
export type SessionOptions = {
  ask: Ask;
  emit: (event: Event) => void;
  audit: Audit;
  load?: typeof selectedFile;
  clock?: () => number;
};

/** The owner must explicitly acknowledge the request, then supply a fresh
 * measurement for each step. The remote connection has no channel for replies. */
export async function inspect(run: string, trial: Trial, signal: AbortSignal, opts: SessionOptions) {
  const clock = opts.clock ?? Date.now;
  const answers = new Set<string>();
  const observations: Snapshot[] = [];
  const reports: ReturnType<typeof compare>['share'][] = [];
  const finish = async (state: string) => {
    const event: Event = {run, state, reports};
    await opts.audit(event);
    opts.emit(event);
    return state;
  };
  if (!isTrial(trial)) throw new Error('Unsupported request');
  await opts.audit({run, state: 'requested', trial});
  try {
    for (const phase of ['ready', ...steps[trial]] as const) {
      signal.throwIfAborted();
      const start = clock(),
        expiresAt = start + answerMs,
        id = randomUUID();
      const previous = observations.at(-1),
        question = {id, trial, phase, mode: previous?.mode ?? -1, expiresAt};
      const waiting: Event = {run, state: 'awaiting-owner', request: id, step: phase, expiresAt};
      await opts.audit(waiting);
      opts.emit(waiting);
      const timeout = AbortSignal.timeout(answerMs);
      const active = AbortSignal.any([signal, timeout]);
      const reply = await opts.ask(question, active);
      signal.throwIfAborted();
      if (timeout.aborted || clock() < start || clock() >= expiresAt || reply.action === 'timeout')
        return finish('expired');
      if (reply.id !== id || answers.has(reply.id)) return finish('invalid-reply');
      answers.add(id);
      if (reply.action === 'stop' || reply.action === 'cancel' || reply.action === 'no')
        return finish(reply.action);
      if (phase === 'ready') {
        if (reply.action !== 'ready') return finish('invalid-reply');
        await opts.audit({run, state: 'approved', id});
        continue;
      }
      if (reply.action !== 'file' || !reply.path) return finish('invalid-reply');
      const data = await (opts.load ?? selectedFile)(reply.path, active);
      active.throwIfAborted();
      const shot = snapshot(data, start, clock(), previous);
      const baseline = observations[0];
      const diff = baseline ? compare(baseline, shot) : undefined;
      // Keep only changed words locally, never the session ID or raw export.
      await opts.audit({run, state: 'accepted', id, step: phase, changes: diff?.local});
      if (diff) reports.push(diff.share);
      observations.push(shot);
      signal.throwIfAborted();
    }
    return finish(reports.every((r) => r.unchanged) ? 'unchanged' : 'differences');
  } catch {
    return finish(signal.aborted ? 'disconnected' : 'incomplete');
  }
}

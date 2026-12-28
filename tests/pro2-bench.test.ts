// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, readFile, realpath, readdir, rm, chmod, stat, symlink, writeFile} from 'node:fs/promises';
import {connect} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {inspectionReads} from '../scripts/m365-inspection/protocol';
import {snapshot, compare, selectedFile, answerMs} from '../scripts/m365-inspection/bench/report';
import {
  inspect,
  isTrial,
  type Event,
  type SessionOptions,
  type Answer,
} from '../scripts/m365-inspection/bench/session';
import {auditTrail, parseOwnerResponse} from '../scripts/m365-inspection/bench/owner';
import {controlSocket, listen} from '../scripts/m365-inspection/bench/broker';

const launch = promisify(execFile),
  session = randomUUID();
function record(order = 1, now = 1000000 + order * 100) {
  const words = new Array<number>(256).fill(0);
  words[0] = 0xfaaf;
  words[178] = 2;
  words.splice(238, 3, 3, 12, 4);
  const bytes = words.flatMap((w) => [w & 255, w >> 8]);
  const timestamp = new Date(now).toISOString();
  const raw = {rawWord: 0, capturedAt: timestamp};
  return {
    schema: 1,
    probeRevision: 'readonly-shfw-7',
    provenance: 'authenticated-vehicle-response',
    captureSession: session,
    captureOrder: order,
    capturedAt: timestamp,
    speedMetresPerSecond: 0,
    firmwareBytes: [65, 23],
    failures: [] as string[],
    ridingMode: {...raw, rawWord: 2},
    controllerStatus: {...raw},
    lightPreference: {...raw},
    blocks: Object.fromEntries(
      Object.entries(inspectionReads).map(([name, {register, length}]) => [
        name,
        {register, capturedAt: timestamp, bytes: bytes.slice(register * 2, register * 2 + length)},
      ])
    ),
    extra: 'must stay private',
  };
}

test('rebuild the 256 words, ignore extra fields and reject stale, inconsistent, repeated or moving samples', () => {
  const take = (r: unknown) => snapshot(r, 1000000, 1000500);
  const a = take(record());
  assert.equal(a.words.length, 256);
  const b = record(2);
  assert.throws(() => snapshot(b, 1000100, 1000300, {...a, firmware: 'none'}));
  const ch = record(2);
  ch.blocks.window240.bytes[2]++;
  const diff = compare(a, snapshot(ch, 1000100, 1000300, a));
  assert.deepEqual(diff.local.words, [{index: 241, before: 0, after: 1}]);
  assert.deepEqual(diff.share.changed, [241]);
  assert.equal(diff.share.matched, 255);
  assert.deepEqual(compare(a, take(b)).share.unchanged, true);
  for (const v of [
    null,
    {},
    [],
    {...b, schema: 2},
    {...b, speedMetresPerSecond: 0.01},
    {...b, failures: ['dropped']},
    {...b, probeRevision: 'old'},
    {...b, provenance: 'sample'},
    {...b, blocks: {}},
    {...b, captureSession: 'wrong'},
    {...b, captureOrder: 0},
    {...b, controllerStatus: null},
    {...b, firmwareBytes: [-2, 3]},
    {...b, capturedAt: 1},
    {...b, ridingMode: {rawWord: 3, capturedAt: b.capturedAt}},
    record(1, 1),
    record(1, 1000600),
  ])
    assert.throws(() => take(v));
  assert.throws(() => snapshot(record(), 1000000, 1000500, a));
  assert.throws(() => snapshot({...b, captureSession: randomUUID()}, 1000000, 1000500, a));
  const bad = record(2);
  bad.blocks.activeProfile.bytes[0] = 3;
  assert.throws(() => take(bad));
  bad.blocks.activeProfile.bytes[0] = 1024;
  assert.throws(() => take(bad));
  bad.blocks.activeProfile.bytes = [];
  assert.throws(() => take(bad));
  assert.throws(() => snapshot(b, 1000000, 1000000 + answerMs + 1));
});
test('fixed steps, valid local replies only, strict expiry and cancelled handoffs', async () => {
  for (const word of ['__proto__', 'lamps ', 'status', 'whoami', 'compare\nother', 'reboot', {}])
    assert.equal(isTrial(word), false);
  for (const trial of ['compare', 'lamps'] as const) {
    let now = 1000000,
      index = 0;
    const sent: Event[] = [],
      history: object[] = [];
    const opt: SessionOptions = {
      clock: () => now,
      audit: async (e) => {
        history.push(e);
      },
      emit: (e) => sent.push(e),
      ask: async (q) => {
        now += 50;
        return q.phase === 'ready'
          ? {id: q.id, action: 'ready'}
          : {id: q.id, action: 'file', path: 'local-only'};
      },
      load: async () => record(++index, now),
    };
    assert.equal(await inspect('abc', trial, new AbortController().signal, opt), 'unchanged');
    const count = trial === 'compare' ? 2 : 3;
    assert.equal(sent.at(-1)?.reports?.length, count - 1);
    assert.equal(sent.length, count + 2);
    assert.equal(new Set(sent.slice(0, -1).map((e) => e.request)).size, count + 1);
    for (const obj of [sent, history])
      assert.doesNotMatch(
        JSON.stringify(obj),
        new RegExp(session + '|must stay private|local-only|firmware|blocks')
      );
    const run = (ask: SessionOptions['ask']) =>
      inspect('abc', trial, new AbortController().signal, {...opt, ask});
    assert.equal(await run(async (q) => ({id: q.id, action: 'stop'})), 'stop');
    assert.equal(await run(async (q) => ({id: q.id, action: 'cancel'})), 'cancel');
    assert.equal(await run(async (q) => ({id: q.id, action: 'no'})), 'no');
    assert.equal(await run(async (q) => ({id: q.id, action: 'file'})), 'invalid-reply');
    assert.equal(await run(async (q) => ({id: q.id, action: 'ready'})), 'invalid-reply');
    assert.equal(
      await run(async (q) => {
        now += answerMs;
        return {id: q.id, action: 'ready'};
      }),
      'expired'
    );
    assert.equal(await run(async () => ({id: 'stale', action: 'cancel'})), 'invalid-reply');
    assert.equal(
      await run(async () => {
        throw Error('private');
      }),
      'incomplete'
    );
    const ctl = new AbortController();
    ctl.abort();
    assert.equal(await inspect('abc', trial, ctl.signal, opt), 'disconnected');
  }
});
test('owner response parser refuses mismatched IDs, arbitrary text, extra lines and relative paths', () => {
  const id = randomUUID();
  for (const action of ['cancel', 'ready', 'stop', 'timeout'])
    assert.deepEqual(parseOwnerResponse(id + '\n' + action + '\n', id), {id, action});
  assert.equal(parseOwnerResponse(id + '\nfile\n/tmp/example.json\n', id).path, '/tmp/example.json');
  for (const input of [
    'wrong\nready',
    id + '\nready\nother',
    id + '\nfile\nrelative',
    id + '\nfile\n/one\ntwo',
    id + '\nanything',
  ])
    assert.throws(() => parseOwnerResponse(input, id));
});

async function temp(t: import('node:test').TestContext) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'bench-')));
  t.after(async () => {
    async function unseal(path: string) {
      await chmod(path, 0o700);
      for (const item of await readdir(path, {withFileTypes: true}))
        if (item.isDirectory()) await unseal(join(path, item.name));
    }
    await unseal(dir);
    await rm(dir, {recursive: true});
  });
  return dir;
}
test('owner-only snapshot reader refuses links and oversized inputs, logs are write-once', async (t) => {
  const dir = await temp(t),
    file = join(dir, 'velunivo-readonly-1700000000000.json'),
    signal = new AbortController().signal;
  await writeFile(file, JSON.stringify(record()));
  assert.deepEqual(await selectedFile(file, signal), record());
  await assert.rejects(selectedFile(file + 'x', signal));
  const link = join(dir, 'velunivo-readonly-1700000000001.json');
  await symlink(file, link);
  await assert.rejects(selectedFile(link, signal));
  await writeFile(file, 'x'.repeat(262145));
  await assert.rejects(selectedFile(file, signal));
  const id = randomUUID(),
    log = await auditTrail(dir, id);
  await log.append({state: 'start'});
  await assert.rejects(auditTrail(dir, id));
  await log.close();
  assert.equal((await stat(join(dir, id))).mode & 0o777, 0o500);
  assert.equal((await stat(join(dir, id, '001.json'))).mode & 0o777, 0o400);
  await assert.rejects(log.append({state: 'start'}));
  await assert.rejects(auditTrail(dir, '../other'));
  await chmod(dir, 0o755);
  await assert.rejects(auditTrail(dir, randomUUID()));
  await assert.rejects(controlSocket(dir, false));
});
test('real local socket and forced-command relay have no remote answer or register input', async (t) => {
  const root = await temp(t),
    dir = join(root, '.velunivo-bench');
  const {mkdir} = await import('node:fs/promises');
  await mkdir(dir, {mode: 0o700});
  const path = await controlSocket(dir, false);
  let prompts = 0,
    now = 1000000,
    number = 0;
  const agent = await listen(path, {
    reports: dir,
    cooldownMs: 0,
    clock: () => now,
    ask: async (q) => {
      prompts++;
      now += 100;
      return q.phase === 'ready'
        ? {id: q.id, action: 'ready'}
        : {id: q.id, action: 'file', path: '/path/private.json'};
    },
    load: async () => record(++number, now),
    onClose: () => {},
  });
  try {
    const bridge = 'scripts/m365-inspection/bench/relay.mjs';
    const invoke = (action: string) =>
      launch(process.execPath, [bridge, dir], {
        timeout: 5000,
        env: {NODE_ENV: 'test', SSH_ORIGINAL_COMMAND: action},
      });
    assert.equal(JSON.parse((await invoke('status')).stdout).state, 'online');
    for (const c of ['write', 'compare now', 'compare\nlamps', '']) await assert.rejects(invoke(c));
    assert.equal(prompts, 0);
    const {stdout} = await invoke('lamps');
    assert.equal(prompts, 4);
    assert.doesNotMatch(stdout, /private|blocks|device|extra/);
    const events = stdout
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    assert.equal(events.at(-1).state, 'unchanged');
    const run = events[0].run;
    const last = await readFile(join(dir, run, '009.json'), 'utf8');
    assert.equal(JSON.parse(last).event.state, 'accepted');
    assert.equal(
      JSON.parse(
        (await launch(process.execPath, [bridge, 'status'], {env: {NODE_ENV: 'test', HOME: root}})).stdout
      ).state,
      'online'
    );
  } finally {
    await agent.stop();
  }
});

test(
  'disconnect cancels the local prompt, the queue is bounded and stop closes all outstanding requests',
  {timeout: 8000},
  async (t) => {
    const dir = await temp(t),
      path = await controlSocket(dir, false);
    const receipts: ((r: Answer) => void)[] = [];
    let aborts = 0;
    const host = await listen(path, {
      reports: dir,
      cooldownMs: 0,
      ask: (q, signal) =>
        new Promise((resolve) => {
          receipts.push((reply) => resolve({...reply, id: q.id}));
          signal.addEventListener(
            'abort',
            () => {
              aborts++;
              resolve({id: q.id, action: 'cancel'});
            },
            {once: true}
          );
        }),
      onClose: () => {},
    });
    function client(word: string) {
      const s = connect(path, () => s.write(word + '\n'));
      const lines: Event[] = [];
      const done = new Promise<void>((ok, fail) => {
        let text = '';
        s.setEncoding('utf8');
        s.on('error', fail);
        s.on('close', () => ok());
        s.on('data', (data) => {
          text += data;
          while (text.includes('\n')) {
            const i = text.indexOf('\n');
            lines.push(JSON.parse(text.slice(0, i)));
            text = text.slice(i + 1);
          }
        });
      });
      const waiting = async (name: string) => {
        for (let i = 0; i < 200; i++) {
          if (lines.some((e) => e.state === name)) return;
          await new Promise((resolve) => setTimeout(resolve, 5));
        }
        throw Error('Expected state missing ' + name);
      };
      return {s, done, waiting, lines};
    }
    try {
      const bogus = client('compare\nforce');
      await bogus.done;
      assert.equal(bogus.lines.length, 0);
      const bad = client('x'.repeat(28));
      await bad.done;
      assert.equal(bad.lines.length, 0);
      const a = client('compare');
      await a.waiting('awaiting-owner');
      const b = client('lamps');
      await b.waiting('queued');
      const c = client('lamps');
      await c.done;
      assert.equal(c.lines[0].state, 'busy');
      a.s.destroy();
      await a.done;
      await b.waiting('awaiting-owner');
      assert.equal(aborts, 1);
      const d = client('compare');
      await d.waiting('queued');
      receipts[1]({id: '', action: 'stop'});
      await Promise.all([b.done, d.done]);
      assert.equal(b.lines.at(-1)?.state, 'stop');
      assert.equal(d.lines.at(-1)?.state, 'stopped');
    } finally {
      await host.stop();
    }
  }
);

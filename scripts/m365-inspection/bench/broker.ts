// SPDX-License-Identifier: AGPL-3.0-only
// One active owner prompt, one waiting request. Every disconnect invalidates
// the associated request even while the dialog or file picker is open.
import {createServer, type Socket} from 'node:net';
import {randomUUID} from 'node:crypto';
import {chmod, lstat, realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {inspect, isTrial, type SessionOptions, type Trial} from './session';
import {auditTrail} from './owner';

type Pending = {run: string; trial: Trial; socket: Socket; controller: AbortController};
type Options = Pick<SessionOptions, 'ask' | 'load' | 'clock'> & {
  reports: string;
  onClose: (event: 'closed' | 'offline') => void;
  cooldownMs?: number;
};
const send = (s: Socket, event: object) => {
  if (!s.destroyed && s.writable) s.write(JSON.stringify(event) + '\n');
};

export async function controlSocket(dir: string, shareWithGroup: boolean) {
  if ((await realpath(dir)) !== dir) throw Error('Use an absolute, canonical, owner-controlled directory');
  const stat = await lstat(dir);
  const owner = process.getuid?.();
  if (!stat.isDirectory() || stat.uid !== owner || (stat.mode & 0o777) !== (shareWithGroup ? 0o710 : 0o700))
    throw Error('A private owner directory or a dedicated 0710 relay directory is required');
  if (shareWithGroup && stat.gid === process.getgid?.()) throw Error('The shared group must be dedicated');
  const socket = join(dir, 'bench.sock');
  if (Buffer.byteLength(socket) > 100) throw Error('Socket path is too long');
  return socket;
}

export async function listen(path: string, opts: Options, group?: number) {
  const sockets = new Set<Socket>(),
    queue: Pending[] = [];
  let active: Pending | undefined,
    closing = false,
    lastPrompt = -Infinity;
  let finished: Promise<void> | undefined;
  const server = createServer((socket) => {
    if (closing || sockets.size >= 5) {
      socket.destroy();
      return;
    }
    sockets.add(socket);
    socket.on('error', () => socket.destroy());
    socket.once('close', () => sockets.delete(socket));
    socket.setTimeout(3000, () => socket.destroy());
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('data', (part) => {
      if (closing || buffer.includes('\n')) {
        socket.destroy();
        return;
      }
      buffer += part;
      if (buffer.length > 24) {
        socket.destroy();
        return;
      }
      if (!buffer.includes('\n')) return;
      const trial = buffer.slice(0, -1);
      if (!buffer.endsWith('\n') || (!isTrial(trial) && trial !== 'status')) {
        socket.destroy();
        return;
      }
      if (trial === 'status') {
        send(socket, {state: active ? 'busy' : 'online'});
        socket.end();
        return;
      }
      if (queue.length || Date.now() - lastPrompt < (opts.cooldownMs ?? 5000)) {
        send(socket, {state: 'busy'});
        socket.end();
        return;
      }
      socket.setTimeout(0);
      const job = {run: randomUUID(), trial, socket, controller: new AbortController()};
      const cancel = () => {
        job.controller.abort();
        const pos = queue.indexOf(job);
        if (pos !== -1) queue.splice(pos, 1);
      };
      socket.once('end', cancel);
      socket.once('close', cancel);
      queue.push(job);
      send(socket, {run: job.run, state: 'queued'});
      drain();
    });
  });
  const stop = () => {
    if (closing) return;
    closing = true;
    server.close();
    active?.controller.abort();
    for (const job of queue.splice(0)) {
      job.controller.abort();
      send(job.socket, {run: job.run, state: 'stopped'});
    }
    for (const socket of sockets) socket.end();
    opts.onClose('offline');
  };
  const drain = () => {
    if (closing || active) return;
    const job = queue.shift();
    if (!job) return;
    active = job;
    lastPrompt = Date.now();
    finished = (async () => {
      const {run, socket, trial, controller} = job;
      const log = await auditTrail(opts.reports, run);
      try {
        const decision = await inspect(run, trial, controller.signal, {
          ...opts,
          audit: log.append,
          emit: (event) => send(socket, event),
        });
        if (decision === 'stop') stop();
      } finally {
        await log.close();
      }
    })()
      .catch(() => {
        send(job.socket, {run: job.run, state: 'audit-failed'});
        stop();
      })
      .finally(() => {
        job.socket.end();
        active = undefined;
        if (!closing) {
          opts.onClose('closed');
          drain();
        }
      });
  };
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(path, () => {
      server.off('error', fail);
      ok();
    });
  });
  server.on('error', stop);
  try {
    const stat = await lstat(path);
    if (!stat.isSocket() || stat.uid !== process.getuid?.() || (group !== undefined && stat.gid !== group))
      throw Error('Unexpected socket owner or group');
    await chmod(path, group === undefined ? 0o600 : 0o660);
  } catch (e) {
    stop();
    throw e;
  }
  return {
    stop: async () => {
      stop();
      await finished;
    },
  };
}

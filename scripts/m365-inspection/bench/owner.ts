// SPDX-License-Identifier: AGPL-3.0-only
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {mkdir, writeFile, chmod, lstat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import type {Answer, Ask} from './session';
import {uuid} from './report';

const script = fileURLToPath(new URL('./owner.applescript', import.meta.url));
const run = promisify(execFile);
export function parseOwnerResponse(out: string, id: string): Answer {
  const [received, action, path, ...rest] = out.replace(/\r?\n$/, '').split(/\r?\n/);
  if (!uuid.test(id) || received !== id || rest.length) throw Error('Invalid receipt');
  if (action === 'file' && path?.startsWith('/') && !/[\x00-\x1f]/.test(path)) return {id, action, path};
  if (!path && (action === 'ready' || action === 'cancel' || action === 'timeout' || action === 'stop'))
    return {id, action};
  throw Error('Invalid reply');
}

export const ask: Ask = async (q, signal) => {
  const key = q.phase === 'ready' ? q.trial + '-ready' : q.phase;
  const mode = ['Drive', 'Eco', 'Sport'][q.mode] ?? 'Waiting for first reading';
  const seconds = Math.floor((q.expiresAt - Date.now()) / 1000);
  if (!uuid.test(q.id) || seconds < 1 || seconds > 120) return {id: q.id, action: 'timeout'};
  try {
    const {stdout} = await run('/usr/bin/osascript', [script, key, q.id, mode, String(seconds)], {
      signal,
      timeout: seconds * 1000,
      maxBuffer: 8192,
    });
    return parseOwnerResponse(stdout, q.id);
  } catch (e) {
    if (signal.aborted || Date.now() + 1500 >= q.expiresAt) return {id: q.id, action: 'timeout'};
    throw e;
  }
};
export async function announce(event: 'online' | 'closed' | 'offline') {
  try {
    await run('/usr/bin/osascript', [script, event], {timeout: 4000, maxBuffer: 8192});
  } catch {
    process.stderr.write('Local notifications unavailable. Check the owner session.\n');
  }
}

export async function auditTrail(directory: string, id: string) {
  if (!uuid.test(id)) throw Error('Invalid run ID');
  const parent = await lstat(directory);
  if (!parent.isDirectory() || parent.uid !== process.getuid?.() || (parent.mode & 0o077) !== 0)
    throw Error('Private directory required');
  const trail = join(directory, id);
  await mkdir(trail, {mode: 0o700});
  let seq = 0,
    sealed = false;
  return {
    async append(event: object) {
      if (sealed) throw Error('Run closed');
      const name = (++seq).toString().padStart(3, '0') + '.json';
      await writeFile(join(trail, name), JSON.stringify({at: new Date().toISOString(), event}) + '\n', {
        flag: 'wx',
        mode: 0o400,
        flush: true,
      });
    },
    async close() {
      sealed = true;
      await chmod(trail, 0o500);
    },
  };
}

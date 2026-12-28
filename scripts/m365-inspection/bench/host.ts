// SPDX-License-Identifier: AGPL-3.0-only
import {join} from 'node:path';
import {homedir} from 'node:os';
import {lstat, mkdir, realpath} from 'node:fs/promises';
import {controlSocket, listen} from './broker';
import {announce, ask} from './owner';

async function main() {
  if (
    process.platform !== 'darwin' ||
    !process.getuid?.() ||
    !process.stdin.isTTY ||
    process.env.SSH_CONNECTION
  )
    throw Error('Start in a local Mac terminal as the logged-in owner.');
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--relay-directory'))
    throw Error('Optional argument: --relay-directory <preconfigured path>.');
  process.umask(0o077);
  const reports = join(await realpath(homedir()), '.velunivo-bench');
  await mkdir(reports, {mode: 0o700, recursive: true});
  const privateSocket = await controlSocket(reports, false);
  const path = args.length ? await controlSocket(args[1], true) : privateSocket;
  const group = args.length ? (await lstat(args[1])).gid : undefined;
  const host = await listen(path, {reports, ask, onClose: (key) => void announce(key)}, group);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(sig, () => void host.stop());
  process.stdout.write(
    'Read-only inspector requests enabled. Keep the inspector open. Press Control-C to stop.\n'
  );
  await announce('online');
}
void main().catch(() => {
  process.stderr.write(
    'Cannot start the Mac inspector broker. Check the owner session and the protected socket directory.\n'
  );
  process.exitCode = 1;
});

// SPDX-License-Identifier: AGPL-3.0-only
// Standalone forced-command entry for the separate, restricted SSH account.
// No dependencies, imports from the workspace, shell, or prompts.
import {Buffer} from 'node:buffer';
import {connect} from 'node:net';
import {join, isAbsolute} from 'node:path';
import {homedir} from 'node:os';

const ssh = process.env.SSH_ORIGINAL_COMMAND !== undefined || !!process.env.SSH_CONNECTION;
const action = ssh ? process.env.SSH_ORIGINAL_COMMAND : process.argv[2];
const directory = ssh ? process.argv[2] : join(homedir(), '.velunivo-bench');
if (
  !['compare', 'lamps', 'status'].includes(action) ||
  !directory ||
  !isAbsolute(directory) ||
  process.argv.length !== 3
) {
  process.stderr.write('Choose compare, lamps, or status.\n');
  process.exitCode = 2;
} else {
  const target = join(directory, 'bench.sock');
  if (Buffer.byteLength(target) > 100) throw Error('Invalid local socket name');
  const connection = connect(target, () => connection.write(action + '\n'));
  let received = false,
    report = '';
  connection.setTimeout(18 * 60 * 1000, () => connection.destroy());
  connection.on('error', () => {
    process.exitCode = 1;
  });
  connection.setEncoding('utf8');
  connection.on('data', (part) => {
    report += part;
    if (report.length > 8192) {
      connection.destroy();
      process.exitCode = 1;
      return;
    }
    while (report.includes('\n')) {
      const i = report.indexOf('\n');
      const line = report.slice(0, i);
      report = report.slice(i + 1);
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        connection.destroy();
        process.exitCode = 1;
        return;
      }
      received = !['queued', 'awaiting-owner'].includes(event.state);
      process.stdout.write(JSON.stringify(event) + '\n');
      if (received && !['unchanged', 'online', 'differences'].includes(event.state)) process.exitCode = 1;
    }
  });
  connection.on('close', () => {
    if (!received) {
      process.stderr.write('Owner session unavailable or interrupted.\n');
      process.exitCode = 1;
    }
  });
  process.stdout.once('error', () => connection.destroy());
  for (const event of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(event, () => connection.destroy());
}

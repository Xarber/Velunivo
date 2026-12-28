// SPDX-License-Identifier: AGPL-3.0-only
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync, renameSync} from 'node:fs';
import {historyAnchors} from './release-anchors.mjs';

const git = (...args) => execFileSync('git', args, {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024}).trim();
const current = process.env.APP_VERSION || JSON.parse(readFileSync('package.json', 'utf8')).version;
const published = JSON.parse(process.env.VELUNIVO_RELEASE_DATES || '{}');
const target = 'src/core/developerReleaseNotes.json';
const notes = existsSync(target) ? JSON.parse(readFileSync(target, 'utf8')) : {};
const commit = git('rev-parse', 'HEAD');
const channel = process.env.VELUNIVO_DELIVERY_CHANNEL || 'development';
if (!['development', 'stable', 'prerelease'].includes(channel)) throw Error('Unknown delivery channel');
const records = historyAnchors(current, published);
records.push({version: current, ref: commit, channel});
const archive = {},
  prior = [];

function describeCommit(sha, title) {
  const files = git('diff-tree', '--root', '--no-commit-id', '--name-only', '-r', sha)
    .split('\n')
    .filter(Boolean);
  const action = title.replace(/^[a-z]+(?:\([^)]*\))?!?:\s*/, '');
  return (
    action +
    '.' +
    (files.length
      ? ' Changed ' +
        files.length +
        ' files: ' +
        files.slice(0, 8).join(', ') +
        (files.length > 8 ? ' and ' + (files.length - 8) + ' more.' : '.')
      : '')
  );
}
function isAncestor(older, newer) {
  const result = spawnSync('git', ['merge-base', '--is-ancestor', older, newer]);
  if (result.status !== 0 && result.status !== 1) throw Error('Cannot verify release ancestry');
  return result.status === 0;
}

for (const item of records) {
  const {version, ref, channel} = item;
  const revision = git('rev-parse', ref + '^{commit}');
  const previous = prior.findLast((candidate) => isAncestor(candidate, revision));
  const raw = git(
    'log',
    '--reverse',
    '--format=%H%x1f%s%x1f%b%x1e',
    previous ? previous + '..' + revision : revision
  );
  notes[version] = raw
    .split('\x1e')
    .filter((s) => s.trim())
    .map((s) => {
      const [sha, title, body] = s.trim().split('\x1f');
      return {sha, title, body: body?.trim() || describeCommit(sha, title), releaseCommit: revision};
    });
  archive[version] = {channel, date: item.date || git('show', '-s', '--format=%cI', revision).slice(0, 10)};
  prior.push(revision);
}
writeFileSync(
  'src/core/buildIdentity.generated.json',
  JSON.stringify({version: current, commit, archive}) + '\n'
);
const temporary = target + '.tmp';
writeFileSync(temporary, JSON.stringify(notes, null, 2) + '\n');
renameSync(temporary, target);

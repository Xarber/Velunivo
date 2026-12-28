// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {previousPublication, publishedDates, taggedVersions} from '../scripts/release-anchors.mjs';

const date = '2026-03-07';
const row = {tagName: 'v2.5.0', isDraft: false, isPrerelease: false, publishedAt: date + 'T12:53:00Z'};

test('a pinned tag, draft, metadata release and channel mismatch never count as a publication', () => {
  const dates = publishedDates([
    row,
    {...row, tagName: '1.0'},
    {...row, tagName: 'v2.5.1', isDraft: true},
    {...row, tagName: 'v2.5.2-testing.1'},
    {...row, tagName: 'v3.0.0', publishedAt: '2026-02-31'},
    {...row, tagName: 'v2.5.1-testing.2', isPrerelease: true},
  ]);
  assert.deepEqual(dates, {'v2.5.0': date, 'v2.5.1-testing.2': date});
  const tags = ['v2.5.0', 'v2.5.1-testing.5', 'v2.5.1', 'v2.5.1-testing.2', 'v2.5.2', 'v2.5.3'];
  assert.equal(previousPublication('v2.5.3', dates, tags), 'v2.5.0');
  assert.equal(previousPublication('v2.5.1-testing.10', dates, tags), 'v2.5.1-testing.2');
  assert.equal(previousPublication('v2.5.1-testing.1', dates, tags), 'v2.5.0');
  assert.equal(previousPublication('dev-2.5.1-9', dates, tags), undefined);
  assert.equal(previousPublication('v2.5.0', dates, tags), undefined);
  assert.equal(previousPublication('v2.5.2', dates, []), undefined);
  const versions = taggedVersions('2.5.3', dates, tags);
  assert.equal(versions.get('2.5.0').channel, 'stable');
  assert.equal(versions.get('2.5.1').ref, 'v2.5.1-testing.2');
  assert.equal(versions.get('2.5.2').channel, 'recorded');
  assert(!versions.has('2.5.3'));
});
test('developer archive excludes unrelated branches and uses exact build receipts between published versions', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'velunivo-archive-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const git = (...args) =>
    execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], {
      cwd,
      encoding: 'utf8',
    }).trim();
  git('init', '-q', '-b', 'development');
  git('config', 'user.name', 'Local');
  git('config', 'user.email', 'qa@example.invalid');
  const setup = (version, subject) => {
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({version}));
    git('add', 'package.json');
    git('commit', '--allow-empty', '-qm', subject);
    return git('rev-parse', 'HEAD');
  };
  setup('2.5.0', 'chore(release): 2.5.0');
  git('tag', 'v2.5.0');
  git('switch', '--quiet', '-c', 'other');
  setup('2.5.8', 'chore(release): unrelated');
  git('tag', 'v2.5.8');
  git('switch', '--quiet', 'development');
  setup('2.5.1', 'chore(release): 2.5.1');
  const commit = setup('2.5.1', 'fix: corrected release');
  setup('2.5.2', 'chore(release): recorded version');
  const head = setup('2.6.0', 'chore(release): current version');
  mkdirSync(join(cwd, 'src/core'), {recursive: true});
  mkdirSync(join(cwd, 'config'));
  const receipt = join(cwd, 'config/development-history.json');
  const previous = {commit, date, version: '2.5.1'};
  writeFileSync(receipt, JSON.stringify([previous]));
  const run = () =>
    execFileSync(process.execPath, [resolve('scripts/generate-developer-changelog.mjs')], {
      cwd,
      encoding: 'utf8',
      stdio: 'pipe',
      env: {
        ...process.env,
        APP_VERSION: '2.6.0',
        VELUNIVO_DELIVERY_CHANNEL: 'development',
        VELUNIVO_RELEASE_DATES: JSON.stringify({'v2.5.0': date, 'v2.5.8': date}),
      },
    });
  run();
  const read = (path) => JSON.parse(readFileSync(join(cwd, 'src/core', path + '.json'), 'utf8'));
  const id = read('buildIdentity.generated'),
    entries = read('developerReleaseNotes');
  assert.equal(id.commit, head);
  assert.equal(id.archive['2.5.0'].channel, 'stable');
  assert.deepEqual(id.archive['2.5.1'], {channel: 'development', date});
  assert.equal(id.archive['2.5.2'].channel, 'recorded');
  assert.equal(id.archive['2.5.8'], undefined);
  assert.equal(entries['2.5.1'].length, 2);
  assert.equal(entries['2.5.1'][1].releaseCommit, commit);
  assert.equal(entries['2.6.0'].length, 1);
  assert.equal(entries['2.6.0'][0].sha, head);
  writeFileSync(receipt, JSON.stringify([{...previous, version: '2.5.2'}]));
  assert.throws(run, /Incorrect development receipt/);
});

// SPDX-License-Identifier: AGPL-3.0-only
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const tagPattern = /^v(\d+\.\d+\.\d+)(?:-testing\.(\d+))?$/;
const options = {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024};
const git = (...args) => execFileSync('git', args, options).trim();
const day = (text) =>
  typeof text === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(text) &&
  Number.isFinite(Date.parse(text)) &&
  new Date(text).toISOString().slice(0, 10) === text;
export function compareVersions(a, b) {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

// Snapshot only tag names and dates. Never send a token or a release body
// between jobs. Recovery uses the same snapshot even if publication has moved.
export function publishedDates(items) {
  const result = {};
  for (const {tagName, isDraft, isPrerelease, publishedAt} of items) {
    const match = tagPattern.exec(tagName);
    const date = publishedAt?.slice(0, 10);
    if (!match || isDraft !== false || isPrerelease !== !!match[2] || !day(date)) continue;
    result[tagName] = date;
  }
  return result;
}

export function taggedVersions(current, published, tags) {
  const selected = new Map();
  for (const tag of tags) {
    const match = tagPattern.exec(tag);
    if (!match || compareVersions(match[1], current) >= 0) continue;
    const version = match[1],
      date = published?.[tag],
      known = day(date),
      rank = match[2] ? Number(match[2]) : Infinity;
    const old = selected.get(version);
    if (old && (old.known !== known ? old.known : old.rank >= rank)) continue;
    selected.set(version, {
      version,
      ref: tag,
      rank,
      known,
      channel: known ? (match[2] ? 'prerelease' : 'stable') : 'recorded',
      date: known ? date : undefined,
    });
  }
  return selected;
}

export function previousPublication(current, published, tags) {
  const match = tagPattern.exec(current);
  if (!match) return;
  // Prereleases can build on other testing builds of the same version. A
  // stable release includes everything since the preceding stable version.
  return tags
    .filter((tag) => {
      const prior = tagPattern.exec(tag);
      if (!prior || !day(published?.[tag]) || (!match[2] && prior[2])) return false;
      const diff = compareVersions(prior[1], match[1]);
      return diff < 0 || (diff === 0 && !!match[2] && !!prior[2] && Number(prior[2]) < Number(match[2]));
    })
    .sort((a, b) => {
      const left = tagPattern.exec(a),
        right = tagPattern.exec(b);
      return (
        compareVersions(right[1], left[1]) ||
        published[b].localeCompare(published[a]) ||
        Number(right[2] || 0) - Number(left[2] || 0)
      );
    })[0];
}

export const reachableTags = () =>
  git('tag', '--merged', 'HEAD', '--list', 'v*').split('\n').filter(Boolean);

export function historyAnchors(current, published) {
  const rows = taggedVersions(current, published, reachableTags());
  const commits = new Set(git('rev-list', 'HEAD').split('\n'));
  // The earlier development branch deliberately had no release tags.
  // Keep known build receipts, and label version bumps without one as
  // reconstructed history. These never become publication baselines.
  const path = 'config/development-history.json';
  if (existsSync(path)) {
    for (const {version, commit, date} of JSON.parse(readFileSync(path, 'utf8'))) {
      if (
        rows.get(version)?.known ||
        compareVersions(version, current) >= 0 ||
        !commits.has(commit) ||
        !day(date)
      )
        continue;
      if (JSON.parse(git('show', commit + ':package.json')).version !== version)
        throw Error('Incorrect development receipt for ' + version);
      rows.set(version, {version, ref: commit, channel: 'development', date});
    }
  }
  const candidates = git('log', '--format=%H', '--grep=^chore(release):', '--', 'package.json')
    .split('\n')
    .filter(Boolean);
  for (const sha of candidates) {
    const {version} = JSON.parse(git('show', sha + ':package.json'));
    if (!/^\d+\.\d+\.\d+$/.test(version) || compareVersions(version, current) >= 0 || rows.has(version))
      continue;
    rows.set(version, {version, ref: sha, channel: 'recorded'});
  }
  return [...rows.values()].sort((a, b) => compareVersions(a.version, b.version));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = execFileSync(
    'gh',
    ['release', 'list', '--limit', '1000', '--json', 'tagName,isDraft,isPrerelease,publishedAt'],
    options
  );
  console.log('published=' + JSON.stringify(publishedDates(JSON.parse(data))));
}

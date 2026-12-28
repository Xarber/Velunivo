// SPDX-License-Identifier: AGPL-3.0-only
// Static limits run in CI. Timings are a repeated, matched-device check.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';

const limits = JSON.parse(
  readFileSync(new URL('../config/performance-budgets.json', import.meta.url), 'utf8')
).web;
export function checkEntry(html, read) {
  const tags = Array.from(
    html.matchAll(/<script\b[^>]*\bsrc=["']\/?(_expo\/static\/js\/web\/[a-zA-Z0-9._-]+\.js)["']/g),
    (match) => match[1]
  );
  assert.ok(
    tags.some((name) => /\/index-[a-f0-9]+\.js$/.test(name)),
    'Missing Expo entry'
  );
  const metrics = {entryHtmlBytes: Buffer.byteLength(html), initialJsBytes: 0, initialJsGzipBytes: 0};
  for (const name of new Set(tags)) {
    const source = read(name);
    assert.ok(source.byteLength, 'Empty script ' + name);
    metrics.initialJsBytes += source.byteLength;
    metrics.initialJsGzipBytes += gzipSync(source, {level: 6}).byteLength;
  }
  for (const [key, value] of Object.entries(metrics))
    assert.ok(value <= limits[key], key + ' ' + value + ' exceeds ' + limits[key]);
  return metrics;
}

export function checkTimings(rows, lab = limits.lab) {
  const report = {};
  for (const mode of ['landing', 'cold', 'archive']) {
    const trials = rows.filter((row) => row.mode === mode && row.cpu === 1);
    assert.ok(new Set(trials.map((t) => t.run)).size >= lab.trials, mode + ' missing trials');
    function within(label, field, read) {
      const samples = trials.map(read).sort((a, b) => a - b);
      assert.ok(
        samples.every((x) => Number.isFinite(x) && x > 0),
        label + ' missing timing'
      );
      const median =
        (samples[Math.floor(samples.length / 2)] + samples[Math.ceil(samples.length / 2) - 1]) / 2;
      report[mode + '.' + label] = median;
      assert.ok(
        median <= lab[field],
        mode + ' ' + label + ' median ' + median + 'ms exceeds ' + lab[field] + 'ms'
      );
    }
    assert.ok(
      trials.every((t) => t.controlled),
      mode + ' did not install the offline shell'
    );
    if (mode === 'landing') within('landing', 'landingMs', (t) => t.landing);
    else within('controls', 'controlsMs', (t) => t.controls);
    within('warm', 'warmMs', (t) => t.warm);
    within('marker', 'markerMs', (t) => t.first.marker);
    for (const name of ['Explore', 'Library', 'Vehicles', 'Settings'])
      within(name, 'firstTabMs', (t) => t.tabs[name]);
    if (mode === 'archive')
      for (const trial of trials) {
        assert.equal(trial.archiveRides, lab.archiveRides, 'Use the same archive size as the baseline');
        const count = trial.after.summaries;
        assert.ok(
          count >= lab.archiveRides && count <= lab.archiveRides * lab.maxSummariesPerRide,
          'Unexpected summary reads ' + count
        );
      }
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [target = 'dist', file] = process.argv.slice(2);
  if (target === '--trials') {
    const rows = readFileSync(file, 'utf8')
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line));
    console.log(checkTimings(rows));
  } else {
    console.log(
      checkEntry(readFileSync(join(target, 'index.html'), 'utf8'), (name) =>
        readFileSync(join(target, name))
      )
    );
  }
}

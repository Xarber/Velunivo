// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkEntry, checkTimings} from '../scripts/check-startup.mjs';

test('export budget measures all boot scripts once, excluding deferred map resources', () => {
  const html =
    '<link rel="preload" href="/_expo/static/js/web/map-12ab.js"><template><script src="/_expo/static/js/web/index-bada55.js"></script><script src="/_expo/static/js/web/vendors-a98abc.js"></script></template>';
  const entries = [];
  const measurement = checkEntry(html, (name) => {
    entries.push(name);
    return Buffer.from('script');
  });
  assert.equal(measurement.initialJsBytes, 12);
  assert.equal(entries.length, 2);
  assert.throws(() => checkEntry('<html></html>', () => Buffer.from('x')), /Missing/);
  assert.throws(() => checkEntry(html, () => Buffer.alloc(0)), /Empty script/);
  assert.throws(() => checkEntry(html, () => Buffer.alloc(3400000)), /exceeds/);
});

function generate() {
  return ['landing', 'archive', 'cold'].flatMap((mode) =>
    Array.from({length: 5}, (_, run) => ({
      mode,
      run,
      cpu: 1,
      controlled: true,
      landing: 500,
      controls: run === 2 ? 2500 : 1100,
      warm: 490,
      first: {marker: 1300},
      tabs: {Explore: 122, Vehicles: 131, Library: 121, Settings: 110},
      archiveRides: 305,
      after: {summaries: 305},
    }))
  );
}
test('the lab uses medians and rejects missing endpoints, duplicate summaries and incomplete repeats', () => {
  const rows = generate();
  assert.equal(checkTimings(rows)['cold.controls'], 1100);
  assert.throws(() => checkTimings(rows.slice(1)), /missing trials/);
  assert.throws(() => checkTimings(rows.map((t) => ({...t, controlled: false}))), /offline/);
  assert.throws(() => checkTimings(rows.map((t) => ({...t, after: {summaries: 610}}))), /summary/);
  assert.throws(() => checkTimings(rows.map((t) => ({...t, first: {}}))), /missing timing/);
  assert.throws(() => checkTimings(rows.map((t) => ({...t, warm: 990}))), /median/);
});

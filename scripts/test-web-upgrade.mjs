// SPDX-License-Identifier: AGPL-3.0-only
// Exercise a real waiting worker on one temporary origin, with two existing exports.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp, readFile, realpath, rename, rm, symlink} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedGuestHistory} from './qa/guest-history.mjs';

const require = createRequire(import.meta.url);
const {chromium} = createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE || import.meta.url)(
  'playwright'
);
const [previous, candidate, expected = require('../package.json').version] = process.argv.slice(2);
if (!candidate)
  throw new Error(
    'Provide the earlier and replacement export directories and optional target version.'
  );
for (const name of ['XCENTER_ID_CLIENT_ID', 'XCENTER_ID_CLIENT_SECRET', 'XCENTER_ID_SESSION_DIR'])
  delete process.env[name];
const {createWebServer} = require('../server/web.ts');
const roots = await Promise.all(
  [previous, candidate].map(async (dir) => {
    const root = await realpath(dir);
    const worker = await readFile(join(root, 'sw.js'), 'utf8');
    assert.ok(
      worker.includes('velunivo-shell-') && !worker.includes('__BUILD__'),
      'Expected a stamped PWA export'
    );
    const html = await readFile(join(root, 'index.html'), 'utf8');
    const main = html.match(/src="(\/?_expo\/static\/js\/web\/index-[a-f0-9]+\.js)"/)?.[1];
    assert.ok(main, 'Expected a production app script');
    return {root, worker, main};
  })
);
assert.notEqual(roots[0].worker, roots[1].worker, 'Two distinct web deliveries are required');

// Read the saved bytes, not just the number of cards on screen. Only guest data created by this run.
async function snapshot(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('velunivo-data');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const store = db.transaction('values').objectStore('values');
      const read = (op) =>
        new Promise((resolve, reject) => {
          op.onsuccess = () => resolve(op.result);
          op.onerror = () => reject(op.error);
        });
      const [seen, ids, samples] = await Promise.all([
        read(store.get('release-seen-v1')),
        read(store.get('ride-history-ids-v1')),
        read(store.getAll(IDBKeyRange.bound('ride-samples-v1:', 'ride-samples-v1:\uffff'))),
      ]);
      const bytes = new TextEncoder().encode(JSON.stringify(samples));
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
      return {
        seen: JSON.parse(seen ?? '[]'),
        rides: JSON.parse(ids ?? '[]'),
        count: samples.length,
        digest,
      };
    } finally {
      db.close();
    }
  });
}

const folder = await mkdtemp(join(tmpdir(), 'velunivo-web-upgrade-'));
const link = join(folder, 'current');
let server, browser;
try {
  await symlink(roots[0].root, link, 'dir');
  server = createWebServer(link);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({channel: process.env.CHROME_CHANNEL || undefined, headless: true});
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: {width: 393, height: 852},
    permissions: ['geolocation'],
    geolocation: {latitude: 45.46, longitude: 9.19, accuracy: 7},
  });
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (err) => errors.push(err.name));
  const button = (name) => page.getByRole('button', {name, exact: true});
  const record = button('Record trip'),
    skip = button('Skip tour'),
    notes = button('Full changelog');
  await seedGuestHistory(page, origin, 2);
  await page.goto(origin + '/?openApp=1', {waitUntil: 'domcontentloaded'});
  await skip.click();
  await record.waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const entry = async () => page.locator('script[src*="/js/web/index-"]').first().getAttribute('src');
  assert.equal(await entry(), roots[0].main);
  const before = await snapshot(page);
  assert.deepEqual(before.rides, ['guest-0', 'guest-1']);
  assert.equal(before.count, 4);
  assert.equal(before.seen.length, 1);
  await page.getByText('Settings', {exact: true}).last().click();
  await page.getByPlaceholder('Search settings').waitFor();
  await symlink(roots[1].root, join(folder, 'next'), 'dir');
  await rename(join(folder, 'next'), link);
  await page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistration()).update().then(() => true)
  );
  const update = button('Update web app');
  await update.waitFor();
  assert.ok(
    await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting)
  );
  assert.deepEqual(await snapshot(page), before);
  await Promise.all([page.waitForNavigation({waitUntil: 'domcontentloaded'}), update.click()]);
  await page.getByPlaceholder('Search settings').waitFor();
  assert.equal(await entry(), roots[1].main);
  assert.equal(await skip.count(), 0);
  assert.equal(await notes.count(), 0);
  assert.deepEqual(await snapshot(page), before);
  await page.getByText('Explore', {exact: true}).last().click();
  const after = {...before, seen: [...new Set([...before.seen, expected])]};
  if (!before.seen.includes(expected)) {
    await notes.waitFor();
    assert.deepEqual(await snapshot(page), before);
    await notes.click();
    await page.waitForURL('**/settings/changelog/' + expected);
  } else {
    await record.waitFor();
    await page.waitForTimeout(500);
    assert.equal(await notes.count(), 0);
  }
  assert.deepEqual(await snapshot(page), after);
  await context.setOffline(true);
  await page.goto(origin + '/', {waitUntil: 'domcontentloaded'});
  await record.waitFor();
  await page.waitForTimeout(650);
  assert.equal(await entry(), roots[1].main);
  assert.equal(await skip.count(), 0);
  assert.equal(await notes.count(), 0);
  assert.deepEqual(await snapshot(page), after);
  assert.deepEqual(errors, []);
  console.log(
    'Passed',
    before.seen[0],
    '→',
    expected,
    'through Settings. Saved rides, release history and offline restart intact.'
  );
} finally {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  await rm(folder, {recursive: true, force: true});
}

// The isolated PeerServer retains its housekeeping timer after the HTTP listener closes.
// Arrive here only after successful assertions and fixture cleanup, like server/start-web.ts.
process.exit(0);

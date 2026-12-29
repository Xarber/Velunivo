// SPDX-License-Identifier: AGPL-3.0-only
// Disposable, signed-out browser contexts. This runs against an existing export.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {seedGuestHistory} from './qa/guest-history.mjs';

const {chromium} = createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE || import.meta.url)('playwright');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8082').origin;
const repetitions = Number(process.env.TRIALS || 3);
const modes = (process.env.SCENARIOS || 'landing,cold,archive').split(',');
const count = Number(process.env.RIDES || 256);
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  headless: true,
  args: ['--disable-background-networking'],
});

async function trial(mode, run) {
  const context = await browser.newContext({
    locale: 'en-US',
    timezoneId: 'Europe/Rome',
    viewport: {width: 390, height: 844},
    permissions: ['geolocation'],
    geolocation: {latitude: 45.4642, longitude: 9.19, accuracy: 6},
  });
  const errors = [];
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(18000);
    page.on('pageerror', (err) => errors.push(err.name));
    const fixtureBytes = mode === 'archive' ? await seedGuestHistory(page, origin, count) : 0;
    const cpu = Number(process.env.CPU || 1);
    if (cpu > 1)
      await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', {rate: cpu});
    await page.addInitScript(() => {
      const observed = (window.trial = {long: [], reads: {}, transactions: 0});
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) observed.long.push(Math.round(entry.duration));
      }).observe({type: 'longtask', buffered: true});
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (key) {
        const label = String(key).split(':')[0];
        observed.reads[label] = (observed.reads[label] || 0) + 1;
        return get.apply(this, arguments);
      };
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function () {
        observed.transactions++;
        return transaction.apply(this, arguments);
      };
      // Observe the actual map marker, added only after the map's load callback.
      const observer = new MutationObserver(() => {
        if (!observed.canvas && document.querySelector('.velunivo-map canvas'))
          observed.canvas = Math.round(performance.now());
        if (document.querySelector('.velunivo-map .maplibregl-marker[role="img"]')) {
          observed.marker = Math.round(performance.now());
          observer.disconnect();
        }
      });
      observer.observe(document, {subtree: true, childList: true});
    });
    const button = (name) => page.getByRole('button', {name, exact: true});
    const clock = () => page.evaluate(() => Math.round(performance.now()));
    const record = button('Record trip');
    const read = () =>
      page.evaluate(() => {
        const {reads, ...result} = window.trial;
        const entry = performance.getEntriesByType('navigation')[0];
        const scripts = performance
          .getEntriesByType('resource')
          .filter((r) => r.name.includes('/_expo/static/js/web/'));
        return {
          response: Math.round(entry.responseStart),
          fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
          scripts: scripts.map((s) => [Math.round(s.responseEnd), s.transferSize, s.decodedBodySize]),
          ...result,
          reads: Object.values(reads).reduce((a, b) => a + b, 0),
          summaries: reads['ride-summary-v1'] || 0,
          samples: reads['ride-samples-v1'] || 0,
        };
      });
    const result = {mode, run, cpu, fixtureBytes, archiveRides: mode === 'archive' ? count : 0};
    await page.goto(origin + (mode === 'landing' ? '/' : '/?openApp=1'), {
      waitUntil: 'commit',
      timeout: 45000,
    });
    if (mode === 'landing') {
      const enter = page.frameLocator('iframe[src*="about.html"]').locator('[data-open-app]').first();
      await enter.waitFor();
      result.landing = await clock();
      await enter.click();
    }
    await button('Skip tour').waitFor();
    result.tour = await clock();
    await button('Skip tour').click();
    await record.waitFor();
    result.controls = await clock();
    await page
      .waitForFunction(
        () => window.trial.marker || document.body.innerText.includes('Map resources unavailable'),
        null,
        {timeout: 8500}
      )
      .catch(() => {});
    result.first = await read();
    result.tabs = {};
    for (const [tab, target] of [
      ['Library', page.getByRole('button', {name: /^Downloaded Maps/}).first()],
      ['Vehicles', button('Add vehicle')],
      ['Settings', page.getByPlaceholder('Search settings')],
      ['Explore', record],
    ]) {
      const time = await clock();
      await page.getByText(tab, {exact: true}).last().click();
      await target.waitFor();
      result.tabs[tab] = (await clock()) - time;
    }
    result.after = await read();
    await page
      .waitForFunction(() => !!navigator.serviceWorker?.controller, null, {timeout: 20000})
      .catch(() => {});
    result.controlled = await page.evaluate(() => !!navigator.serviceWorker?.controller);
    await page.goto(origin + '/', {waitUntil: 'commit'});
    await record.waitFor();
    result.warm = await clock();
    await page
      .waitForFunction(
        () => window.trial.marker || document.body.innerText.includes('Map resources unavailable'),
        null,
        {timeout: 8500}
      )
      .catch(() => {});
    result.cached = await read();
    if (mode === 'archive' && process.env.BASELINE !== '1') {
      assert.equal(result.first.samples, 0, 'startup must leave legacy GPS samples on disk');
      assert.equal(result.after.samples, 0, 'switching main tabs must not require raw GPS');
      assert.equal(result.cached.samples, 0, 'a warm start must keep the same boundary');
      await button('Plan a ride').filter({hasText: 'Plan a ride'}).click();
      await button('Plan bicycle & car routes').waitFor();
      const expected = Math.min(20, count) * 2;
      await page.waitForFunction(n => window.trial.reads['ride-samples-v1'] >= n, expected);
      result.planner = await read();
      assert.equal(result.planner.samples, expected, 'only read the selected vehicle’s pace window');
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify(result));
  } finally {
    await context.close();
  }
}

try {
  assert.ok(Number.isInteger(count) && count > 0 && count <= 550);
  for (let run = 1; run <= repetitions; run++) {
    for (const mode of modes) await trial(mode, run);
  }
} finally {
  await browser.close();
}

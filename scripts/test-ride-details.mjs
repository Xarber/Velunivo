// SPDX-License-Identifier: AGPL-3.0-only
// Disposable guest storage only. Never run these fixtures in an existing user context.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

const require = createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE || import.meta.url);
const {chromium} = require('playwright');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8082');
const output = process.env.VELUNIVO_CHECK_DIR;
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  headless: true,
  args: ['--disable-background-networking', '--disk-cache-size=8192000'],
});
if (output) await mkdir(output, {recursive: true});
const violations = [];

async function check(theme, width, height, reducedMotion) {
  const context = await browser.newContext({
    locale: 'en-US',
    timezoneId: 'Europe/Rome',
    viewport: {width, height},
    colorScheme: theme,
    reducedMotion,
    permissions: ['geolocation'],
    geolocation: {latitude: 45.4642, longitude: 9.19, accuracy: 6},
    serviceWorkers: 'block',
  });
  try {
    await context.addInitScript(
      ({count, lang}) => {
        if (sessionStorage.seeded) return;
        sessionStorage.seeded = 'yes';
        localStorage.setItem(
          'navigation-v1',
          JSON.stringify({developerMode: true, groupName: 'Alex', ...(lang ? {language: lang} : {})})
        );
        localStorage.setItem('developer-sample-data', 'true');
        localStorage.setItem(
          'last-vehicle-battery-v1',
          JSON.stringify({'default-scooter': {percent: 69, timestamp: Date.now() - 400000}})
        );
        const preview = [
          [9.18, 45.46],
          [9.1803, 45.461],
          [9.1803, 45.465],
          [9.183, 45.466],
          [9.1865, 45.464],
          [9.19, 45.464],
          [9.19, 45.465],
          [9.192, 45.465],
          [9.196, 45.468],
        ];
        localStorage.setItem(
          'places-v1',
          JSON.stringify(
            ['Library', 'Park', 'Home', 'Central station'].map((name, i) => ({
              name,
              address: 'Sample road ' + (i + 1),
              id: 'synthetic-' + i,
              coordinate: preview[i],
            }))
          )
        );
        const ids = [];
        for (let i = 0; i < count; i++) {
          let id = 'fixture-' + i;
          const startedAt = Date.now() - 86400 * 1000 * i - 1200000;
          const r = {
            id,
            name:
              i === 0 ? 'Along the canal' : i === 1 ? 'Through the park to the station' : 'Morning loop ' + i,
            vehicle: {
              id: i % 4 ? 'default-scooter' : 'bike',
              kind: i % 4 ? 'escooter' : 'ebike',
              name: i % 4 ? 'E-scooter' : 'City bike',
              maxSpeed: 25,
              ridingLimit: 25,
            },
            startedAt,
            endedAt: startedAt + 800000 + (i % 5) * 83000,
            startLabel: 'Duomo',
            endLabel: 'Porta Venezia',
            status: 'finished',
            chunks: 1,
            samples: preview.length,
            meters: 3778 + (i % 3) * 410,
            preview,
            pathCleanupVersion: 2,
            energyAnalysisVersion: 2,
            reliability: {schema: 1, peerReconnects: 0},
            batteryUsagePercent: 12 + (i % 4),
            batteryUsageSource: 'manual',
          };
          localStorage.setItem('ride-summary-v1:' + id, JSON.stringify(r));
          ids.push(id);
          localStorage.setItem(
            'ride-samples-v1:' + id + ':0',
            JSON.stringify(
              preview.map((coordinate, n) => {
                const timestamp = startedAt + n * 4000;
                const reading = (value, unit) => ({source: 'vehicle', timestamp, value, unit});
                return {
                  fix: {coordinate, speed: n === 0 ? 0 : 4 + n / 3, accuracy: 4, timestamp},
                  compass: null,
                  accelerometer: null,
                  gyroscope: null,
                  bluetooth: {
                    vehicleId: r.vehicle.id,
                    state: 'connected',
                    simulated: false,
                    timestamp,
                    fields: {
                      voltage: reading(40 - n / 10, 'V'),
                      speed: reading(4 + n / 3, 'm/s'),
                      batteryPercent: reading(94 - n, '%'),
                      batteryTemperature: reading(23 + n / 2, '°C'),
                      current: reading(2, 'A'),
                    },
                  },
                };
              })
            )
          );
        }
        localStorage.setItem('ride-history-ids-v1', JSON.stringify(ids));
      },
      {count: 16}
    );
    const page = await context.newPage(),
      errors = [];
    page.setDefaultTimeout(10500);
    page.on('pageerror', (err) => errors.push(err.message));
    const button = (name) => page.getByRole('button', {name, exact: true});
    const choice = (name) => page.getByRole('radio', {name, exact: true});
    const slider = (name) => page.getByRole('slider', {name, exact: true});
    const go = async (path) => {
      await page.goto(new URL('/' + path, origin).href, {waitUntil: 'domcontentloaded', timeout: 45000});
    };
    async function checkView(id) {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(320);
      const full = theme + '-' + id;
      if (output) await page.screenshot({path: join(output, full + '.png')});
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
        false,
        full + ' overflow'
      );
      if (process.env.VELUNIVO_AXE_PATH) {
        if (!(await page.evaluate(() => !!window.axe)))
          await page.addScriptTag({path: process.env.VELUNIVO_AXE_PATH});
        const issues = await page.evaluate(async () => {
          const report = await window.axe.run(document, {
            runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']},
          });
          return report.violations.map((v) => [
            v.id,
            v.nodes.length,
            v.nodes.slice(0, 3).map((n) => n.html.slice(0, 200)),
          ]);
        });
        if (issues.length) violations.push([full, issues]);
      }
      console.log(full, 'checked');
    }
    const selected = async (name) => assert.equal(await choice(name).getAttribute('aria-checked'), 'true');
    await go('?openApp=1');
    await button('Skip tour').click();
    await page.waitForTimeout(400);
    await go('offline/rides');
    const expand = page.getByRole('button', {name: /^Details · /}).first();
    await expand.waitFor();
    const start = button('Start again').first();
    await start.scrollIntoViewIfNeeded();
    const bounds = await start.boundingBox();
    assert.ok(bounds.width > 105 && bounds.height > 42 && bounds.height < 98, JSON.stringify(bounds));
    await checkView('ride-cards');
    const preview = page.getByRole('group', {name: /Map preview of/}).first();
    await preview.waitFor();
    assert.equal(await preview.evaluate((el) => !!el.closest('button')), false);
    await expand.click();
    await button('Delete recorded ride').first().waitFor();
    assert.equal(await expand.getAttribute('aria-expanded'), 'true');
    await expand.click();
    await button('Ride analytics').first().click();
    await choice('Overview').waitFor();
    await checkView('report');
    const moreChoices=button('Show more options');
    const firstChoices=button('Show first options');
    const group=page.getByRole('radiogroup',{name:'Ride analytics'});
    const left=()=>group.evaluate(el=>el.scrollLeft);
    await moreChoices.click();
    await page.waitForFunction(()=>document.querySelector('[role=radiogroup]')?.scrollLeft>30);
    await selected('Overview');
    for(let i=0;i<6&&await moreChoices.count();i++){
      await page.waitForTimeout(350);
      if(await moreChoices.count())await moreChoices.click();
    }
    await firstChoices.click();
    await page.waitForFunction(()=>document.querySelector('[role=radiogroup]')?.scrollLeft<1);
    assert.ok(await left()<1);
    await selected('Overview');
    await choice('Overview').press('End');
    await selected('Compare');
    await choice('Compare').press('Home');
    await selected('Overview');
    await choice('Performance').click();
    const plot = slider('Speed versus voltage');
    await plot.waitFor();
    await plot.scrollIntoViewIfNeeded();
    await plot.press('End');
    assert.equal(await plot.getAttribute('aria-valuenow'), await plot.getAttribute('aria-valuemax'));
    await plot.press('ArrowLeft');
    assert.equal(await plot.getAttribute('aria-valuenow'), '8');
    await checkView('scatter');
    await choice('Diagnostics').click();
    await page.getByText('Sensor reliability', {exact: true}).waitFor();
    await checkView('sensors');
    await choice('Compare').click();
    await page.getByText('Other ride moving speed', {exact: true}).first().waitFor();
    await checkView('compare');
    await go('offline/insights');
    const line = slider('Ride distance');
    await line.press('End');
    await slider('Ride duration').waitFor();
    assert.equal(
      await slider('Ride duration').getAttribute('aria-valuenow'),
      await line.getAttribute('aria-valuenow')
    );
    await line.press('Home');
    assert.equal(await line.getAttribute('aria-valuenow'), '1');
    await checkView('insights');
    await go('settings/ride-statistics');
    await choice('All time').press('ArrowRight');
    await selected('This month');
    await checkView('stats');
    await go('settings/group-riding');
    const more = button('About Group voice chat');
    await more.scrollIntoViewIfNeeded();
    await more.press('Enter');
    const panel = page.getByRole('dialog', {name: 'Group voice chat'});
    await panel.waitFor();
    await checkView('help');
    assert.ok(await panel.isVisible(), 'focus-induced scrolling keeps help open');
    await page.keyboard.press('Escape');
    await panel.waitFor({state: 'hidden'});
    assert.ok(await more.evaluate((el) => document.activeElement === el), 'reader focus returned');
    await page.setViewportSize({width: 675, height: 320});
    await more.click();
    await panel.waitFor();
    const rect = await panel.boundingBox();
    assert.ok(rect.y >= 0 && rect.y + rect.height <= 320, 'short window ' + JSON.stringify(rect));
    await button('Close information').click();
    await panel.waitFor({state: 'hidden'});
    await page.setViewportSize({width, height});
    await go('settings/exploration');
    await button('Explorer rewards').click();
    await button('Classic arrow').waitFor();
    const sky = button('Sky 3000 XP');
    await sky.waitFor();
    assert.ok(await sky.isDisabled(), 'visible reward cost and disabled state');
    await checkView('rewards');
    await go('scooter/default-scooter');
    await button('Vehicle performance').waitFor();
    await checkView('vehicle');
    await button('Vehicle performance').click();
    await choice('7 days').click();
    await selected('7 days');
    await slider('Moving speed trend').first().waitFor();
    await checkView('trends');
    assert.deepEqual(errors, []);
    console.log(theme, 'row actions, chart selection, help, time filters and focus passed');
  } catch (error) {
    const current = context.pages()[0];
    if (output && current && !current.isClosed())
      await current.screenshot({path: join(output, theme + '-failed.png')}).catch(() => undefined);
    throw error;
  } finally {
    await context.close();
  }
}
try {
  await check('light', 375, 812, 'no-preference');
  await check('dark', 320, 700, 'reduce');
  assert.deepEqual(violations, []);
} finally {
  if (violations.length) console.log(JSON.stringify(violations));
  await browser.close();
}

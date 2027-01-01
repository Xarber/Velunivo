// SPDX-License-Identifier: AGPL-3.0-only
// Run against a full Expo production export, never a user's browser profile.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8082').origin;
const version = process.env.EXPO_PUBLIC_APP_VERSION || require('../package.json').version;
const previousBuild = require('../config/development-history.json').filter(row=>row.version!==version).at(-1);
const output = process.env.VELUNIVO_CHECK_DIR;
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  args: ['--disable-background-networking', '--disk-cache-size=8192000'],
});

async function visit(theme, mode) {
  const context = await browser.newContext({
    viewport: {width: 393, height: 852},
    locale: 'en-US',
    colorScheme: theme,
    reducedMotion: theme === 'dark' ? 'reduce' : 'no-preference',
    permissions: ['geolocation'],
    geolocation: {latitude: 45.4638, longitude: 9.19, accuracy: 4},
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const button = (name) => page.getByRole('button', {name, exact: true});
  const skip = button('Skip tour');
  const record = button('Record trip');
  const requests = () => page.evaluate(() => window.geoChecks);
  const capture = async (name, target) => {
    await target.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const rect = await target.boundingBox();
    const window = page.viewportSize();
    assert.ok(
      rect &&
        rect.x >= -1 &&
        rect.y >= -1 &&
        rect.x + rect.width <= window.width + 1 &&
        rect.y + rect.height <= window.height + 1,
      name + ' clipped ' + JSON.stringify(rect)
    );
    if (output) {
      await mkdir(output, {recursive: true});
      await page.screenshot({path: join(output, theme + '-' + name + '.png')});
    }
  };
  try {
    await page.addInitScript(() => {
      window.geoChecks = 0;
      for (const method of ['watchPosition', 'getCurrentPosition']) {
        const original = navigator.geolocation[method].bind(navigator.geolocation);
        navigator.geolocation[method] = (...args) => {
          window.geoChecks++;
          return original(...args);
        };
      }
    });
    const go = (path) => page.goto(origin + path, {waitUntil: 'domcontentloaded'});
    const flags = async (changes = {}) =>
      page.evaluate(async (changes) => {
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open('velunivo-data');
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        try {
          const tx = db.transaction('values', 'readwrite');
          const values = tx.objectStore('values');
          for (const [key, value] of Object.entries(changes)) values.put(JSON.stringify(value), key);
          const seen = values.get('release-seen-v1');
          const welcome = values.get('welcome-seen-v1');
          await new Promise((resolve, reject) => {
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error);
          });
          return [welcome.result, JSON.parse(seen.result || '[]')];
        } finally {
          db.close();
        }
      }, changes);
    // Dismissal and routing intentionally do not block on IndexedDB. Verify
    // the committed values from a separate transaction before reloading.
    const expectAcknowledgment = async (releases) => {
      const deadline = Date.now() + 2500;
      let actual = await flags();
      while ((actual[0] !== 'true' || !actual[1].includes(version)) && Date.now() < deadline) {
        await page.waitForTimeout(40);
        actual = await flags();
      }
      assert.deepEqual(actual, ['true', releases]);
    };
    if (mode === 'direct') {
      await go('/settings/changelog/' + version);
      await page
        .getByText('Velunivo ' + version, {exact: true})
        .first()
        .waitFor();
      assert.equal(await skip.count(), 0);
      assert.equal(await requests(), 0);
      const path = '/settings/changelog/developer/' + version;
      await go(path);
      await page.waitForTimeout(800);
      assert.equal(await page.getByText('Developer release notes', {exact: true}).count(), 0);
      await flags({'navigation-v1': {developerMode: true}});
      await go(path);
      await page.getByText('Developer release notes', {exact: true}).first().waitFor();
      await page
        .getByText(/[a-f0-9]{40}/i)
        .first()
        .waitFor();
      assert.equal(await requests(), 0);
      assert.deepEqual(errors, []);
      await go('/settings/whats-new');
      const openVersion = (v) => button('Show full changelog · ' + v);
      await openVersion(version).waitFor();
      assert.ok(
        (await page.getByRole('button', {name: /Show full changelog/}).count()) < 35,
        'History should mount a window of release cards'
      );
      assert.ok(previousBuild?.commit && previousBuild?.version);
      await openVersion(previousBuild.version).click();
      await page.waitForURL('**/settings/changelog/' + previousBuild.version);
      await page.getByText('Velunivo ' + previousBuild.version, {exact: true}).last().waitFor();
      await button('Developer release notes').click();
      await page.waitForURL('**/settings/changelog/developer/' + previousBuild.version);
      await page
        .getByText(previousBuild.commit, {exact: true})
        .first()
        .waitFor();
      await page
        .getByText('No developer notes for this version.', {exact: true})
        .count()
        .then((count) => assert.equal(count, 0));
      assert.equal(await requests(), 0);
      assert.deepEqual(errors, []);
      console.log('Direct links, virtualized archive and gated, version-specific developer notes passed');
      return;
    }
    const packages = [['ios', 'iPhone & iPad', 'ipa'], ['android', 'Android', 'apk']];
    await page.route('**/api/releases/latest', (route) =>
      route.fulfill({
        json: {
          version: '1.0.2',
          downloads: packages.map(([platform, , format]) => ({
            platform,
            size: 2000000,
            url: 'https://github.com/Xarber/Velunivo/releases/download/v1.0.2/Velunivo.' + format,
          })),
        },
      })
    );
    await go('/');
    const landing = page.frameLocator('iframe[src*="about.html"]');
    for (const [, name, format] of packages) {
      const link = landing.getByRole('link', {name: new RegExp(name + '.*v1\\.0\\.2.*2 MB.*' + format, 'i')});
      await link.waitFor({timeout: 7000});
    }
    const enter = landing.locator('[data-open-app]').first();
    await enter.waitFor();
    assert.equal(await requests(), 0);
    assert.equal(await page.locator('script[src*="/_expo/static/js/web/index-"]').count(), 0);
    await enter.click();
    await capture('welcome', skip);
    const progress = page.getByRole('progressbar', {name: 'Welcome to Velunivo'});
    assert.equal(await progress.getAttribute('aria-valuenow'), '1');
    assert.equal(await progress.getAttribute('aria-valuetext'), 'Step 1 of 4');
    assert.equal(await requests(), 0);
    const mainMap = page.locator('.velunivo-map canvas').first();
    assert.equal(await mainMap.count(), 0, 'no live map behind welcome');
    assert.equal((await flags())[0], 'pending');
    await page.reload({waitUntil: 'domcontentloaded'});
    await skip.waitFor();
    assert.equal(await requests(), 0);
    await button('Continue').press('Enter');
    await page.getByText('Make it your ride', {exact: true}).waitFor();
    assert.equal(await progress.getAttribute('aria-valuenow'), '2');
    assert.equal(await progress.getAttribute('aria-valuetext'), 'Step 2 of 4');
    await button('Back').click();
    await page.getByText('Welcome to Velunivo', {exact: true}).waitFor();
    await page.setViewportSize({width: 740, height: 340});
    await button('Continue').click();
    await capture('wide', button('Back'));
    const frame = await page.getByTestId('tour-preview').last().boundingBox();
    const back = await button('Back').boundingBox();
    const top = await skip.boundingBox();
    assert.ok(
      frame && back && top && frame.y >= top.y + top.height && frame.y + frame.height <= back.y - 8,
      'The short tour must show the entire preview above the fixed actions'
    );
    await page.setViewportSize({width:568,height:320});
    await button('Back').click();
    for (const [step, text] of [
      'Compare bicycle and road routes', 'Choose your vehicle and riding limit',
      'Follow directions, or record a trip', 'Check road signs and local rules',
    ].entries()) {
      const description = page.getByText(text, {exact:false}).last();
      await capture('short-' + step, description);
      const preview = await page.getByTestId('tour-preview').last().boundingBox();
      const copy = await description.boundingBox();
      const primary = button(step === 3 ? 'Let’s ride' : 'Continue');
      const controls = await primary.boundingBox();
      assert.ok(preview && copy && controls && preview.x + preview.width <= copy.x &&
        copy.y + copy.height <= controls.y && preview.y + preview.height <= controls.y,
        'The preview and explanation should both fit before the main action');
      if (step < 3) await primary.click();
    }
    await capture('finish', button('Let’s ride'));
    assert.equal(await requests(), 0);
    assert.equal(await mainMap.count(), 0, 'no rendered map while browsing the tour');
    await (mode === 'complete' ? button('Let’s ride') : skip).click();
    // Follow a link in the same tab before the IndexedDB write settles. A
    // welcome that returns here would hide the next page's primary action.
    if (mode === 'skip') await go('/');
    await record.waitFor();
    await page.waitForFunction(() => window.geoChecks > 0);
    await mainMap.waitFor();
    await expectAcknowledgment([version]);
    await page.setViewportSize({width: 393, height: 852});
    await go('/');
    await record.waitFor();
    assert.equal(await skip.count(), 0);
    await flags({'release-seen-v1': ['2.10.1']});
    await go('/');
    await capture('news', button('Full changelog'));
    await mainMap.waitFor();
    assert.equal(await requests(), 0);
    assert.deepEqual((await flags())[1], ['2.10.1']);
    await button('Full changelog').click();
    await page.waitForURL('**/settings/changelog/' + version);
    await expectAcknowledgment(['2.10.1', version]);
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, {timeout: 30000});
    await context.setOffline(true);
    await go('/');
    await record.waitFor();
    assert.equal(await button('Full changelog').count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      theme,
      mode,
      'landing, interruption, permission order, back, update history, and offline restart passed'
    );
  } catch (error) {
    if (output) {
      await mkdir(output, {recursive: true});
      await page.screenshot({path: join(output, 'failure-' + mode + '.png')}).catch(() => {});
    }
    console.error(mode, page.url(), errors);
    throw error;
  } finally {
    await context.close();
  }
}
try {
  for (const [theme, mode] of [
    ['light', 'complete'],
    ['dark', 'skip'],
    ['dark', 'direct'],
  ]) {
    if (!process.env.TOUR_CASE || process.env.TOUR_CASE === mode) await visit(theme, mode);
  }
} finally {
  await browser.close();
}

// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {withEntryShell} from '../scripts/entry-shell.mjs';

const processed = await withEntryShell(
  '<html><body><script src="/_expo/static/js/web/index-001.js" defer></script></body></html>'
);
const source = processed.match(/<script>([\s\S]+?)<\/script>/)[1];
const origin = 'https://velunivo.test';

async function open(path, opened = null, storageBlocked = false) {
  const window = new EventTarget();
  const location = new URL(path, origin);
  const stored = new Map();
  if (opened) stored.set('velunivo-web-opened-v1', opened);
  const dom = [];
  const timers = new Set();
  const sandbox = {
    window,
    location,
    URL,
    URLSearchParams,
    Set,
    Symbol,
    Map,
    setTimeout: (fn) => {
      timers.add(fn);
      return fn;
    },
    clearTimeout: (fn) => timers.delete(fn),
    navigator: {},
    history: {
      replaceState: (_state, _unused, url) => {
        location.href = url.href;
      },
    },
    localStorage: {
      getItem: (k) => {
        if (storageBlocked) throw Error('Storage disabled');
        return stored.get(k) ?? null;
      },
      setItem: (k, v) => {
        if (storageBlocked) throw Error('Storage disabled');
        stored.set(k, v);
      },
    },
    document: {
      body: {
        appendChild(el) {
          if (!dom.includes(el)) dom.push(el);
        },
      },
      querySelector: () => ({
        content: {
          querySelectorAll: () => [
            {attributes: [{name: 'src', value: '/_expo/static/js/web/index-001.js'}]},
          ],
        },
        remove() {},
      }),
      createElement(tag) {
        return Object.assign(new EventTarget(), {
          tag,
          contentWindow: {postMessage() {}},
          setAttribute(key, value) {
            this[key] = value;
          },
          replaceChildren(...args) {
            this.nodes = args;
          },
          remove() {
            if (dom.includes(this)) dom.splice(dom.indexOf(this), 1);
          },
        });
      },
    },
  };
  window.matchMedia = () => new EventTarget();
  vm.runInNewContext(source, sandbox);
  await new Promise((resolve) => setImmediate(resolve));
  return {
    dom,
    stored,
    location,
    timers,
    window,
    message: (from, source, data = 'velunivo:open-web-app') =>
      window.dispatchEvent(Object.assign(new Event('message'), {source, origin: from, data})),
  };
}

test('first visit runs just the public landing and handles early clicks before starting Expo exactly once', async () => {
  const {dom, stored, timers, message, window, location} = await open('/?utm_campaign=ride');
  assert.deepEqual(
    dom.map((el) => el.tag),
    ['iframe']
  );
  const frame = dom[0].contentWindow;
  message('https://another.test', frame);
  message(origin, {});
  message(origin, frame, 'unrelated');
  assert.equal(stored.size, 0);
  assert.equal(dom.length, 1);
  message(origin, frame);
  message(origin, frame);
  assert.equal(stored.get('velunivo-web-opened-v1'), 'true');
  assert.equal(location.searchParams.get('utm_campaign'), 'ride');
  assert.equal(location.searchParams.get('openApp'), '1');
  assert.equal(dom[1].src, '/_expo/static/js/web/index-001.js');
  window.dispatchEvent(new Event('velunivo:entry-ready'));
  assert.deepEqual(
    dom.map((el) => el.tag),
    ['script']
  );
  assert.equal(timers.size, 0);
});

test('app and sharing routes avoid landing even if storage is locked and a broken bundle has a retry link', async () => {
  for (const route of ['/settings', '/?openApp=1', '/share/route', '/?plan=1']) {
    const {dom, location} = await open(route, null, true);
    assert.deepEqual(
      dom.map((el) => el.tag),
      ['script']
    );
    dom[0].onerror();
    assert.equal(dom[1].nodes[1].href, location.href);
  }
  const opened = await open('/', 'true');
  assert.equal(opened.dom[0].tag, 'script');
  const disabled = await open('/?landing=1', 'true', true);
  disabled.message(origin, disabled.dom[0].contentWindow);
  assert.equal(disabled.location.search, '?openApp=1');
  assert.equal(disabled.dom[1].tag, 'script');
});

test('only known content-hashed map entries become candidates for early fetch',async()=>{
 const html=await withEntryShell(processed,['/_expo/static/js/web/MapSurface.web-01ab.js','/other.js','/_expo/static/js/web/technicalNotes-01ab.js']);
 assert.ok(html.includes('MapSurface.web-01ab.js'));
 assert.ok(!html.includes('technicalNotes-01ab.js'));
 assert.ok(!html.includes('/other.js'));
});

test('only allowlisted local hashed language chunks are eligible for a hint',async()=>{
 const html=await withEntryShell(processed,[
   '/_expo/static/js/web/it-123abc.js','/_expo/static/js/web/es.json-ab12.js',
   'https://other.invalid/_expo/static/js/web/it-11.js','/_expo/static/js/web/zz-12.js',
   '/_expo/static/js/web/de-test.js','/_expo/static/js/web/fr-03.js?x=3']);
 assert.ok(html.includes('it-123abc.js'));
 assert.ok(html.includes('es.json-ab12.js'));
 for(const path of ['other.invalid','zz-12.js','de-test.js','fr-03.js'])assert.ok(!html.includes(path));
});

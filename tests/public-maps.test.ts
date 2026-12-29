// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  offlineSearch,
  publicMapClient,
  publicMapHeaders,
  providerBusy,
  searchMessage,
} from '../src/services/publicMaps';
import {requestJson} from '../src/services/request';
import {setDiagnosticSink, type DiagnosticEvent} from '../src/core/diagnosticEvents';

const url = 'https://photon.komoot.io/api/?q=sample';
const response = (body: unknown, status = 200) => ({response: new Response(null, {status}), body});

test('native public calls name the application without a device identifier, browsers keep their own identity', () => {
  assert.deepEqual(publicMapHeaders(false), {Accept: 'application/json'});
  const native = publicMapHeaders(true);
  assert.match(native['User-Agent']!, /^Velunivo\/[\d.]+[^ ]* \(\+https:\/\/velunivo\.xcenter\.it\/\)$/);
});

test('one slow host does not block another, queued duplicates reuse the first valid result', async () => {
  let done!: () => void;
  const gate = new Promise<void>((resolve) => {
    done = resolve;
  });
  let route = 0,
    search = 0;
  const fetch = publicMapClient(
    true,
    async (endpoint, options) => {
      if (endpoint === url) {
        search++;
        assert.match(new Headers(options?.headers).get('User-Agent')!, /^Velunivo\//);
        return response({features: []});
      }
      route++;
      assert.equal(options?.method, 'POST');
      assert.equal(options.body, '{"example":true}');
      await gate;
      return response({shape: [1]});
    },
    0,
  );
  const a = fetch('https://route.example/height', {example: true});
  const b = fetch(url);
  const c = fetch(url);
  assert.deepEqual([route, search], [1, 1]);
  done();
  assert.deepEqual(await b, {features: []});
  assert.deepEqual(await a, {shape: [1]});
  assert.deepEqual(await c, {features: []});
  assert.deepEqual(await fetch(url), {features: []});
  assert.deepEqual([route, search], [1, 1]);
});

test('a replaced query leaves the queue without a second HTTP call and a failure can be retried', async () => {
  const controller = new AbortController();
  const calls: string[] = [];
  const fetch = publicMapClient(
    false,
    async (endpoint) => {
      calls.push(endpoint);
      if (calls.length === 1) return response({}, 429);
      if (calls.length === 2) return response({}, 503);
      if (calls.length === 3) return response({error: 'not geocoding data'});
      return response({features: [1]});
    },
    0,
  );
  const first = fetch(url);
  const waiting = fetch(url + '-outdated', undefined, controller.signal);
  controller.abort();
  await assert.rejects(first, new RegExp(providerBusy));
  await assert.rejects(waiting, /cancelled/);
  await assert.rejects(fetch(url, undefined, controller.signal), /cancelled/);
  await assert.rejects(fetch(url), /service unavailable/);
  await assert.rejects(fetch(url), /Address search unavailable/);
  assert.deepEqual(await fetch(url), {features: [1]});
  assert.deepEqual(calls, Array(4).fill(url));
  assert.equal(searchMessage(new Error(providerBusy)), providerBusy);
  assert.equal(searchMessage(new Error('Unexpected token <')), 'Address search unavailable');
  assert.equal(searchMessage('bad payload'), 'Address search unavailable');
});

test('HTML rate limits keep status and neither page text nor the search term appear in diagnostics', async () => {
  const prior = globalThis.fetch;
  const logs: DiagnosticEvent[] = [];
  setDiagnosticSink((event) => logs.push(event));
  try {
    let code = 429;
    globalThis.fetch = async () => new Response('<html>gateway excerpt</html>', {status: code});
    assert.equal((await requestJson(url)).response.status, 429);
    code = 200;
    await assert.rejects(requestJson(url), /service unavailable/);
    assert.doesNotMatch(JSON.stringify(logs), /sample|gateway excerpt/);
  } finally {
    globalThis.fetch = prior;
    setDiagnosticSink(undefined);
  }
});

test('unavailable geocoding still returns downloaded places. Superseded searches do not start disk reads', async () => {
  const err = new Error('Bad Gateway');
  const controller = new AbortController();
  const lookup = async (term: string) => [{name: term}];
  assert.deepEqual(await offlineSearch('park', err, controller.signal, lookup), [{name: 'park'}]);
  await assert.rejects(
    offlineSearch('park', err, undefined, async () => []),
    /Address search unavailable/,
  );
  await assert.rejects(
    offlineSearch('park', err, undefined, async () => {
      throw err;
    }),
    /Address search unavailable/,
  );
  await assert.rejects(
    offlineSearch('park', err, controller.signal, async () => {
      controller.abort();
      return [1];
    }),
    /Bad Gateway/,
  );
  let asked = false;
  await assert.rejects(
    offlineSearch('park', err, controller.signal, async () => {
      asked = true;
      return [1];
    }),
    /Bad Gateway/,
  );
  assert.equal(asked, false);
});

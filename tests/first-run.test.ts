// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeIntroduction,
  announcementItems,
  initialIntroduction,
  deferHomeMap,
  launchInfo,
  previewLifecycle,
  releaseKey,
  seenReleases,
  sharePermissionRequest,
  welcomeKey,
} from '../src/core/firstRun';
import {readStartupData} from '../src/core/startupData';

test('a first launch interrupted after saving the garage still needs the tour, unlike an upgraded install', async () => {
  const entries = new Map<string, string>();
  const read = () =>
    readStartupData({
      multiGet: async (keys) => keys.map((key) => [key, entries.get(key) ?? null] as const),
    });
  const kind = ({welcomed, existingData, seen}: ReturnType<typeof launchInfo>) =>
    initialIntroduction(welcomed, existingData, seen, '3');
  const first = await read();
  assert.equal(first.markWelcomePending, true);
  assert.equal(kind(first.launch), 'welcome');
  entries.set('vehicles-v1', '{}');
  assert.equal(kind((await read()).launch), 'news');
  entries.set(welcomeKey, 'pending');
  assert.equal(kind((await read()).launch), 'welcome');
  const storage = {
    getItem: async (key: string) => entries.get(key) ?? null,
    multiSet: async (rows: [string, string][]) => {
      for (const [k, v] of rows) entries.set(k, v);
    },
  };
  await acknowledgeIntroduction(storage, 'welcome', '3');
  const ready = await read();
  assert.equal(ready.markWelcomePending, false);
  assert.equal(kind(ready.launch), null);
  assert.deepEqual(ready.launch.seen, ['3']);
  assert.equal(entries.get(welcomeKey), 'true');
  await acknowledgeIntroduction(storage, 'news', '4');
  await acknowledgeIntroduction(storage, 'news', '4');
  assert.deepEqual(seenReleases(entries.get(releaseKey)!), ['3', '4']);
  await assert.rejects(
    acknowledgeIntroduction(
      {
        ...storage,
        multiSet: async () => {
          throw Error('Disk full');
        },
      },
      'news',
      '5'
    ),
    /Disk full/
  );
  assert.equal(entries.get(releaseKey), '["3","4"]');
});

test('release acknowledgments ignore damaged data and stay bounded', () => {
  for (const data of [null, '', '{wrong', '{}', 'null', '[false,12]'])
    assert.deepEqual(seenReleases(data), []);
  const raw = Array.from({length: 105}, (_, i) => String(i));
  assert.deepEqual(seenReleases(JSON.stringify(raw)), raw.slice(-100));
});

test('announcements include distinct skipped changes with usable notes and never more than three', () => {
  const releases = ['Map', 'Map', 'Weather', 'Rides', 'Vehicles', 'Settings'].map((title, i) => ({
    version: String(6 - i),
    items: [{title, text: 'Improved'}],
  }));
  const select = (seen: string[], version = '6') =>
    announcementItems(releases, version, seen).map((item) => item.title);
  assert.deepEqual(select(['1']), ['Map', 'Weather', 'Rides']);
  assert.deepEqual(select(['4']), ['Map']);
  assert.deepEqual(select(['3']), ['Map', 'Weather']);
  assert.deepEqual(select(['6']), ['Map']);
  assert.deepEqual(select([]), ['Map']);
  assert.deepEqual(select(['2'], '7'), []);
  releases[0].items[0].text = '  ';
  assert.deepEqual(select(['2']), []);
});

test('iOS alert transitions do not restart a pending preview or run in background', () => {
  const events: string[] = [];
  const change = previewLifecycle(
    () => events.push('start'),
    () => events.push('stop')
  );
  for (const state of [
    null,
    'inactive',
    'background',
    'active',
    'inactive',
    'active',
    'active',
    'inactive',
    'background',
    'background',
    'inactive',
    'active',
  ])
    change(state);
  assert.deepEqual(events, ['start', 'stop', 'start']);
});

test('overlapping preview requests share the same OS question, and settling allows a later fresh check', async () => {
  let count = 0;
  const ask = sharePermissionRequest(async () => {
    count++;
    if (count === 2) throw new Error('Permission service failed');
    return {granted: count > 2};
  });
  const a = ask();
  assert.equal(ask(), a);
  assert.deepEqual(await a, {granted: false});
  assert.equal(count, 1);
  await assert.rejects(ask(), /service failed/);
  assert.deepEqual(await ask(), {granted: true});
  assert.equal(count, 3);
});

test('skipped updates group successive highlights for the same feature', () => {
  const rows = [
    {version: '4', items: [{title: 'Fixes', text: 'Faster start', icon: 'construct'}]},
    {version: '3', items: [{title: 'Five-day forecast', text: 'See the next days', icon: 'cloud'}]},
    {
      version: '2',
      items: [
        {title: 'Weather', text: 'View the next few hours', icon: 'cloud'},
        {title: 'Maps', text: 'Route preview', icon: 'map'},
      ],
    },
    {version: '1', items: []},
  ];
  assert.deepEqual(
    announcementItems(rows, '4', ['1']).map((x) => x.title),
    ['Fixes', 'Five-day forecast', 'Maps']
  );
});

test('only defer the initial home map behind a full-screen new-user tour', () => {
  assert.equal(deferHomeMap(false, null, true, false), true);
  assert.equal(deferHomeMap(true, 'welcome', true, false), true);
  assert.equal(deferHomeMap(true, 'news', true, false), false);
  assert.equal(deferHomeMap(true, null, true, false), false);
  assert.equal(deferHomeMap(true, 'welcome', true, true), false);
  assert.equal(deferHomeMap(false, null, false, false), false);
  assert.equal(deferHomeMap(false, null, true, true), false);
});

// SPDX-License-Identifier: AGPL-3.0-only
// A separate blank page avoids timing the fixture generator or a legacy-storage
// migration. No real app data, account, navigation session or Bluetooth access.
export async function seedGuestHistory(page, origin, count) {
  if (!Number.isInteger(count) || count < 1 || count > 550) throw new RangeError('Invalid guest archive size');
  const url = origin + '/__seed_guest';
  await page.route(url, (route) => route.fulfill({contentType: 'text/html', body: '<!doctype html>'}));
  await page.goto(url);
  await page.unroute(url);
  return page.evaluate(async (count) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('velunivo-data', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('values');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const existing = await new Promise((resolve, reject) => {
      const reading = db.transaction('values').objectStore('values').count();
      reading.onsuccess = () => resolve(reading.result);
      reading.onerror = () => reject(reading.error);
    });
    if (existing) {
      db.close();
      throw new Error('Populate only an empty disposable browser context.');
    }
    let bytes = 0;
    const ids = [];
    const tx = db.transaction('values', 'readwrite');
    const data = tx.objectStore('values');
    function put(key, value) {
      const raw = JSON.stringify(value);
      bytes += raw.length;
      data.put(raw, key);
    }
    const preview = Array.from({length: 70}, (_, n) => [9.18 + n * 0.0004, 45.46 + n * 0.00035]);
    const vehicle = {
      id: 'default-scooter',
      name: 'E-scooter',
      kind: 'escooter',
      maxSpeed: 25,
      ridingLimit: 25,
    };
    const now = Date.now();
    for (let i = 0; i < count; i++) {
      const id = 'guest-' + i;
      const startedAt = now - (i + 1) * 86400000;
      const endedAt = startedAt + 800000;
      ids.push(id);
      put('ride-summary-v1:' + id, {
        name: 'Guest loop ' + i,
        id,
        startedAt,
        endedAt,
        status: 'finished',
        vehicle,
        startLabel: 'Start',
        endLabel: 'Park',
        start: preview[0],
        end: preview.at(-1),
        preview,
        samples: 400,
        chunks: 2,
        meters: 3850,
        pathCleanupVersion: 2,
        energyAnalysisVersion: 2,
        reliability: {schema: 1, peerReconnects: 0},
        batteryUsageSource: 'manual',
        batteryUsagePercent: 12,
      });
      for (let part = 0; part < 2; part++) {
        put(
          'ride-samples-v1:' + id + ':' + part,
          Array.from({length: 200}, (_, j) => {
            const n = part * 200 + j;
            const timestamp = startedAt + 2000 * n;
            const field = (value, unit) => ({timestamp, source: 'vehicle', value, unit});
            return {
              fix: {
                timestamp,
                coordinate: [9.18 + n * 0.000075, 45.46 + n * 0.000068],
                accuracy: 5,
                speed: 5,
              },
              compass: null,
              accelerometer: null,
              gyroscope: null,
              bluetooth: {
                vehicleId: vehicle.id,
                state: 'connected',
                timestamp,
                simulated: true,
                fields: {
                  voltage: field(42 - n / 200, 'V'),
                  speed: field(5, 'm/s'),
                  current: field(3, 'A'),
                  batteryPercent: field(92 - Math.floor(n / 34), '%'),
                  batteryTemperature: field(22, '°C'),
                },
              },
            };
          })
        );
      }
    }
    put('ride-history-ids-v1', ids);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    return bytes;
  }, count);
}

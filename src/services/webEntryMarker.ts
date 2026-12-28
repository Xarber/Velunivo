// SPDX-License-Identifier: AGPL-3.0-only
import {WEB_ENTRY_KEY} from '../core/webEntry';
export const databaseName = 'velunivo-data';

// Check only the old marker. A visit to the landing page must not create
// storage or migrate unrelated app records before the visitor opens the app.
export function readPreviousWebEntry(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName);
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onblocked = () => resolve(null);
    request.onerror = () => resolve(null);
    request.onsuccess = () => {
      const db = request.result;
      try {
        if (!db.objectStoreNames.contains('values')) {
          resolve(null);
          return;
        }
        const get = db.transaction('values', 'readonly').objectStore('values').get(WEB_ENTRY_KEY);
        get.onsuccess = () => resolve(get.result === 'true' ? 'true' : null);
        get.onerror = () => resolve(null);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

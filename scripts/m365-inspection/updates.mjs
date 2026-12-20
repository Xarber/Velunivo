// SPDX-License-Identifier: AGPL-3.0-only
// Outside the Bluetooth page. Never send a device identifier or configuration.
import {checkAnnouncements} from './announcements.mjs';
import {pathToFileURL} from 'node:url';

function versionParts(version, build) {
  if (typeof version !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) ||
      typeof build !== 'string' || !/^\d{1,9}$/.test(build)) throw new Error('Invalid Utility version');
  return [...version.split('.'), build].map(Number);
}

export async function checkUtility(version, build, request = fetch) {
  const local = versionParts(version, build);
  const response = await request('https://utility.cfw.sh/web/version.json', {
    redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('Utility metadata unavailable');
  const data = await response.json();
  if (data?.package_name !== 'utility_flutter') throw new Error('Unexpected Utility package');
  const remote = versionParts(data.version, data.build_number);
  const difference = remote.findIndex((v, i) => v !== local[i]);
  return {checkedAt: new Date().toISOString(), version: data.version, build: data.build_number,
    utility: difference < 0 ? 'current' : remote[difference] > local[difference] ? 'update available' : 'local ahead',
    shfw: 'unknown — no verified model-specific release feed'};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const utility = await checkUtility(process.argv[2], process.argv[3]);
    const announcements = process.argv[4] ? await checkAnnouncements(process.argv[4]) : undefined;
    console.log(JSON.stringify({...utility, announcements}, null, 2));
  } catch (error) {
    console.error('Update status unknown.', error.message);
    process.exitCode = 1;
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
// Only public announcements. An announcement cannot establish compatibility.
const source = 'https://t.me/s/scooterhackingupdates';
const stable = /^3\.\d{1,5}\.\d{1,5}$/;
function compare(a,b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[1] - y[1] || x[2] - y[2];
}
export async function checkAnnouncements(installed, request = fetch) {
  if (!stable.test(installed) || typeof installed !== 'string') throw new Error('Expected SHFW 3 version');
  const response = await request(source, {credentials:'omit', redirect:'error', signal:AbortSignal.timeout(6000)});
  if (!response.ok) throw new Error('Announcement check unavailable');
  const html = await response.text();
  if (html.length > 2000000) throw new Error('Unexpected page size');
  const releases = [];
  for (const post of html.split('data-post="scooterhackingupdates/').slice(1)) {
    const id = post.match(/^(\d+)"/)?.[1];
    const title = post.match(/<b>SHFW v?(3\.\d{1,5}\.\d{1,5}) is now available[.!]?<\/b>/i);
    if (id && title) releases.push({version:title[1], url:source+'/'+id});
  }
  releases.sort((a,b)=>compare(b.version,a.version));
  const newest = releases[0] ?? null;
  return {checkedAt:new Date().toISOString(), newestObservedAnnouncement:newest,
    newerAnnouncement:newest ? compare(newest.version,installed)>0 : null,
    compatibleUpdate:'unknown', source};
}

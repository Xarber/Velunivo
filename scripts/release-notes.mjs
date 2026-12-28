import {conventionalChanges} from './conventional-changes.mjs';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const current = process.env.RELEASE_TAG || '';
import {previousPublication, reachableTags} from './release-anchors.mjs';
const published = JSON.parse(process.env.VELUNIVO_RELEASE_DATES || '{}');
const previous = previousPublication(current, published, reachableTags());
if (
  !previous &&
  process.env.VELUNIVO_DELIVERY_CHANNEL &&
  process.env.VELUNIVO_DELIVERY_CHANNEL !== 'development'
) {
  throw Error('No verified earlier publication is reachable. Check the release catalog and Git history.');
}
const args = ['log', '--format=%H%x09%s', ...(previous ? [`${previous}..HEAD`] : [])];
const lines = execFileSync('git', args, {encoding: 'utf8'}).trim().split('\n');
const names = {
  feat: 'Features',
  fix: 'Fixes',
  perf: 'Performance',
  refactor: 'Refactoring',
  ci: 'Build and release',
  docs: 'Documentation',
  test: 'Verification',
  chore: 'Maintenance',
};
const groups = new Map();
for (const line of lines) {
  const [sha, subject] = line.split('\t');
  if (!subject) continue;
  for (const change of conventionalChanges(subject)) {
    const title = names[change.type] || 'Other changes';
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(`- ${change.text} (${sha.slice(0, 7)})`);
  }
}
let notes = `# ${current || 'Velunivo release'}\n\n`;
notes += previous
  ? 'Changes since ' + previous + '.\n\n'
  : 'Recorded development history. No prior publication was verified.\n\n';
for (const [name, entries] of groups) notes += `## ${name}\n\n${entries.join('\n')}\n\n`;
notes +=
  '## Installation\n\n- iPhone: unsigned IPA, intended for AltStore Classic or SideStore re-signing.\n- Simulator: .app.zip, not an IPA; requires an Apple Silicon Simulator.\n- Android: APK. Without configured signing secrets, the build uses Expo’s development signing key.\n- Web: web.zip, also available as a workflow artifact; serve its contents with the bundled web/PeerServer service. Build information and binary checksums are consolidated in build_info.json.\n\nScheduled ETAs exclude traffic. Route eligibility is unverified. See README for provider setup and tested limitations.\n';
writeFileSync('release-notes.md', notes);

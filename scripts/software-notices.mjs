// SPDX-License-Identifier: AGPL-3.0-only
// Bundle redistributable notices as data so the app can show them offline.
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const notices = [
  ['Velunivo', 'AGPL-3.0-only', 'LICENSE'],
  ['Material Design Icons 7.4.47', 'Pictogrammers · Apache-2.0', 'docs/licenses/Pictogrammers.txt','docs/licenses/Apache-2.0.txt'],
  ['Ionicons', 'MIT', 'docs/licenses/Ionicons-MIT.txt'],
  ['PeerJS', 'MIT', 'docs/licenses/PeerJS-MIT.txt'],
  ['PeerServer', 'MIT', 'docs/licenses/PeerServer-MIT.txt'],
  ['Expo Template', 'MIT', 'docs/licenses/EXPO-TEMPLATE-MIT.txt'],
];
export function softwareNotices() {
  return notices.map(([name,license,...files])=>({
    name,license,
    text:files.map(file=>readFileSync(file,'utf8').trimEnd()).join('\n\n'),
  }));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  writeFileSync('src/core/softwareNotices.json', JSON.stringify(softwareNotices(),null,2)+'\n');
}

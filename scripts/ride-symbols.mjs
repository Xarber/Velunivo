// SPDX-License-Identifier: AGPL-3.0-only
// Input is the unmodified mdi.js in @mdi/js 7.4.47. Read path strings only.
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import assert from 'node:assert/strict';

const file = process.argv[2];
const data = readFileSync(file, 'utf8');
assert.equal(createHash('sha256').update(data).digest('hex'),
  '0edde73c83c07bc4d8675e96aba3a853a1fc8fa2b251e3f5f6dede4d0332ab3f', 'Use the pinned 7.4.47 export');
const names = [
  'bicycle-electric', 'scooter-electric', 'phone-hangup-outline', 'pin',
  'weather-partly-cloudy', 'weather-cloudy', 'weather-rainy', 'weather-fog',
  'weather-lightning-rainy', 'weather-hail', 'weather-snowy', 'weather-windy',
  'thermometer-high', 'thermometer-low', 'weather-night', 'weather-night-partly-cloudy',
  'thermometer', 'water-outline', 'windsock', 'weather-cloudy-clock',
];
const paths = {};
for (const name of names) {
  const variable = 'mdi' + name.split('-').map(x => x[0].toUpperCase()+x.slice(1)).join('');
  const path = data.match(new RegExp('^export var '+variable+' = "([^"]+)";', 'm'))?.[1];
  assert.ok(path && /^M[ .0-9a-zA-Z,-]+$/.test(path), name);
  paths[name] = path;
}
writeFileSync('src/components/rideSymbolPaths.json', JSON.stringify(paths,null,2)+'\n');
writeFileSync('docs/licenses/Pictogrammers.txt', readFileSync(join(dirname(file),'LICENSE'),'utf8').replaceAll('\r\n','\n'));

// SPDX-License-Identifier: AGPL-3.0-only
// Expo Router 57 imports query-string 7, which calls a CommonJS decoder.
// The fixed decoder exports an ES module. Normalize the import for Node
// and Metro without touching URL parsing. Remove with the next Router upgrade.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const file = createRequire(require.resolve('expo-router/package.json')).resolve('query-string');
const original = "const decodeComponent = require('decode-uri-component');";
const patched = "const decoder = require('decode-uri-component');\nconst decodeComponent = decoder.default ?? decoder;";
const source = readFileSync(file, 'utf8');
if (!source.includes(patched)) {
  if (source.split(original).length !== 2) throw new Error('Review query-string compatibility before building.');
  writeFileSync(file, source.replace(original, patched));
}
if (require(file).parse('destination=Via%20Roma').destination !== 'Via Roma') {
  throw new Error('Expo Router query decoder failed its startup check.');
}

// plist 5 has named exports only. The TypeScript loader adds __esModule,
// so simple-plist's old import helper can incorrectly yield undefined.
const plist = createRequire(require.resolve('xcode')).resolve('simple-plist');
const local = createRequire(plist);
const legacy = 'var plist_1 = __importDefault(require("plist"));';
const normalized = 'var plist_1 = { default: require("plist") };';
for (const part of ['parse', 'stringify', 'writeFile', 'writeFileSync']) {
  const name = local.resolve('./' + part + '.js');
  const content = readFileSync(name, 'utf8');
  if (content.includes(normalized)) continue;
  if (content.split(legacy).length !== 2) throw new Error('Review simple-plist compatibility before building.');
  writeFileSync(name, content.replace(legacy, normalized));
}
const helper = require(plist);
if (helper.parse(helper.stringify({ test: 'Velunivo' })).test !== 'Velunivo') {
  throw new Error('Apple property list import failed its startup check.');
}

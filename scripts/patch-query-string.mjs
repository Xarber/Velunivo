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

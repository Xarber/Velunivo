// SPDX-License-Identifier: AGPL-3.0-only
import Ajv from 'ajv';
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
const root = new URL('../', import.meta.url);
const read = p => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const manifest = read('uads.json');
const validate = new Ajv().compile(read('config/uads-schema.json'));
assert(validate(manifest), JSON.stringify(validate.errors));
const registry = read('config/uads-requirements.json');
const ids = registry.map(r => r.id);
assert.equal(new Set(ids).size, ids.length);
assert.deepEqual(manifest.requirements.map(r => r.id).sort(), ids.sort());
for (const item of [...registry, ...manifest.requirements]) {
  const url = new URL(item.evidence, root);
  assert(url.href.startsWith(root.href) && statSync(url).isFile(), item.id);
}
for (const e of manifest.exceptions) {
  assert(ids.includes(e.id) && Date.parse(e.approvedAt) <= Date.now() && Date.parse(e.expiresAt) > Date.now());
}
for (const key of manifest.quality) assert(read('package.json').scripts[key]);
assert(statSync(new URL(read('config/release-metadata.json').workflow, root)).isFile());
const budget = read('config/performance-budgets.json').inspection;
assert.equal(budget.maxRetries, 4);
assert.equal(budget.maximumRequests, 34 + budget.maxRetries);
console.log(ids.length, 'registered controls, structure only');

// SPDX-License-Identifier: AGPL-3.0-only
import Ajv from 'ajv';
import assert from 'node:assert/strict';
import {readFileSync, realpathSync, statSync} from 'node:fs';
import {isAbsolute, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const validate = new Ajv().compile(read('config/uads-schema.json'));
const inventory = [
  'QA-001',
  'QA-002',
  'SEC-001',
  'REL-001',
  'OPS-001',
  'DOC-001',
  'UI-001',
  'UI-002',
  'UI-003',
  'PLAT-001',
  'PLAT-002',
  'DATA-001',
  'DEV-001',
  'DEV-002',
  'DIST-001',
];
const registryFields = ['title', 'appliesTo', 'verification', 'evidence', 'gate', 'exception'];
function localFile(path) {
  assert(typeof path === 'string' && !isAbsolute(path), 'Expected repository-relative evidence');
  const resolved = realpathSync(resolve(root, path));
  assert(!relative(root, resolved).startsWith('..') && statSync(resolved).isFile(), path);
}

export function checkProject(
  manifest = read('uads.json'),
  registry = read('config/uads-requirements.json'),
  limits = read('config/performance-budgets.json')
) {
  assert(validate(manifest), JSON.stringify(validate.errors));
  const controls = new Map(registry.map((item) => [item.id, item]));
  assert.equal(controls.size, registry.length, 'Duplicate registry entry');
  const status = new Map(manifest.requirements.map((item) => [item.id, item]));
  assert.equal(status.size, manifest.requirements.length, 'Duplicate declaration');
  assert.deepEqual([...controls.keys()].sort(), [...status.keys()].sort());
  for (const name of inventory) assert(status.has('UADS-' + name), 'Missing control ' + name);
  const waived = new Set();
  for (const item of manifest.exceptions) {
    assert(
      status.get(item.id)?.status === 'waived' && !waived.has(item.id),
      'Unknown or duplicate exception'
    );
    assert(
      Date.parse(item.approvedAt) <= Date.now() && Date.parse(item.expiresAt) > Date.now(),
      'Invalid exception date'
    );
    waived.add(item.id);
  }
  for (const [id, control] of controls) {
    const declaration = status.get(id);
    assert(Number.isInteger(control.section) && control.section >= 0 && control.section <= 52, id);
    for (const key of registryFields)
      assert(typeof control[key] === 'string' && control[key].trim(), id + ' needs ' + key);
    assert.equal(control.priority, declaration.applicability, id);
    assert.equal(declaration.status === 'waived', waived.has(id), 'Exception mismatch ' + id);
    assert.equal(
      declaration.status === 'not-applicable',
      declaration.applicability === 'not-applicable',
      id
    );
    assert(
      Array.isArray(control.dependencies) &&
        control.dependencies.every((dep) => dep !== id && controls.has(dep)),
      'Invalid dependency ' + id
    );
    localFile(control.evidence);
    localFile(declaration.evidence);
    if (declaration.status === 'passed')
      assert.match(declaration.evidence, /^docs\/reports\//, 'Link a verification report for ' + id);
  }
  const pkg = read('package.json');
  for (const key of manifest.quality) assert(pkg.scripts[key]);
  localFile(read('config/release-metadata.json').workflow);
  assert.equal(limits.inspection.maxRetries, 4);
  assert.equal(limits.inspection.maximumRequests, 36 + limits.inspection.maxRetries);
  for (const [group, keys] of [
    [limits.web, ['entryHtmlBytes', 'initialJsBytes', 'initialJsGzipBytes']],
    [
      limits.web.lab,
      [
        'trials',
        'archiveRides',
        'maxSummariesPerRide',
        'landingMs',
        'controlsMs',
        'markerMs',
        'warmMs',
        'firstTabMs',
      ],
    ],
    [limits.web.field, ['largestContentfulPaintMs', 'interactionToNextPaintMs', 'layoutShift']],
    [limits.native, ['jsStartToStoreReadyMs', 'firstInteractionMs', 'maxFrameMs60Hz']],
    [limits.storage, ['summaryBatch', 'routePreview', 'paceBatch']],
  ])
    for (const key of keys)
      assert(Number.isFinite(group[key]) && group[key] > 0, 'Missing performance target ' + key);
  return status.size;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(checkProject(), 'registered controls, structure only');
}

// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkProject} from '../scripts/validate-uads.mjs';
const read = (path) => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const catalog = read('config/uads-requirements.json');
const project = read('uads.json');
const budgets = read('config/performance-budgets.json');

test('controls reject missing evidence and inconsistent declarations', () => {
  assert.equal(checkProject(project, catalog, budgets), catalog.length);
  for (const edit of [
    (p) => p.requirements.push(p.requirements[0]),
    (p) => p.requirements.pop(),
    (p) => (p.requirements[0].status = 'waived'),
    (p) => (p.requirements[0].status = 'passed'),
    (p) => (p.requirements[0].status = 'not-applicable'),
    (p) => (p.requirements[0].applicability = 'optional'),
    (p) => (p.requirements[0].evidence = '/etc/hosts'),
    (p) => (p.project.platforms = ['web']),
  ]) {
    const p = structuredClone(project);
    edit(p);
    assert.throws(() => checkProject(p, catalog, budgets));
  }
  for (const edit of [
    (r) => r.push(r[0]),
    (r) => (r[0].section = -1),
    (r) => (r[0].dependencies = ['unknown']),
    (r) => (r[0].verification = ''),
  ]) {
    const r = structuredClone(catalog);
    edit(r);
    assert.throws(() => checkProject(project, r, budgets));
  }
  const without = structuredClone(budgets);
  delete without.web.lab.firstTabMs;
  assert.throws(() => checkProject(project, catalog, without), /firstTabMs/);
});

test('exception records require the same control and an unexpired date', () => {
  const p = structuredClone(project);
  p.requirements[0].status = 'waived';
  const note = {
    id: p.requirements[0].id,
    scope: 'test',
    reason: 'test',
    risk: 'test',
    mitigation: 'test',
    approval: 'synthetic test',
    approvedAt: '2000-01-01',
    expiresAt: '2000-01-02',
  };
  p.exceptions = [note];
  assert.throws(() => checkProject(p, catalog, budgets), /date/);
  note.expiresAt = new Date(Date.now() + 3600000).toISOString();
  assert.equal(checkProject(p, catalog, budgets), catalog.length);
  p.exceptions.push(note);
  assert.throws(() => checkProject(p, catalog, budgets), /duplicate/);
});

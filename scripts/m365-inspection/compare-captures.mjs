#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
import {readFile} from 'node:fs/promises';
import {compareCaptures} from './captureDiff.ts';

const [, , beforePath, afterPath] = process.argv;
if (!beforePath || !afterPath || process.argv.length !== 4) {
  console.error('Usage: npx tsx scripts/m365-inspection/compare-captures.mjs BEFORE.json AFTER.json');
  process.exitCode = 2;
} else {
  try {
    const [before, after] = await Promise.all([beforePath, afterPath].map(async path => JSON.parse(await readFile(path, 'utf8'))));
    const result = compareCaptures(before, after);
    console.log(JSON.stringify(result, null, 2));
    if (result.configurationChanges.length === 0 && !result.ordinaryMode.changed) console.log('No configuration-word or ordinary-mode difference observed.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Capture comparison failed');
    process.exitCode = 1;
  }
}

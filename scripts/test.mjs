#!/usr/bin/env node
// Runs every *.test.ts file under tests/ with the Node test runner and tsx.
// Usage: node scripts/test.mjs [filter-substring]
import { readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const testsDir = join(root, 'tests');
const filter = process.argv[2] ?? '';

/** @param {string} dir @returns {string[]} */
function collect(dir) {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...collect(p));
    else if (name.endsWith('.test.ts')) out.push(p);
  }
  return out.sort();
}

let files = collect(testsDir);
if (filter) files = files.filter((f) => relative(root, f).includes(filter));
if (files.length === 0) {
  console.error('No test files matched.');
  process.exit(1);
}
console.log(`Running ${files.length} test file(s)...`);
const result = spawnSync(
  process.execPath,
  // Test files run one at a time: several suites share temp-dir and process
  // assertions (sandboxes, ports), so cross-file parallelism makes them flaky.
  ['--import', 'tsx', '--test', '--test-concurrency=1', '--test-reporter=spec', ...files],
  { cwd: root, stdio: 'inherit', env: process.env },
);
process.exit(result.status ?? 1);

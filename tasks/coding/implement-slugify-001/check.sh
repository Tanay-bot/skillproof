#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { slugify } from './src/slugify.mjs';
const cases = [
  ['Hello, World!', 'hello-world'],
  ['  Crème Brûlée  ', 'creme-brulee'],
  ['a---b__c', 'a-b-c'],
  ['--Already-Slug--', 'already-slug'],
  ['¿Qué tal?', 'que-tal'],
  ['V2.0 Release!!', 'v2-0-release'],
  ['___', 'item'],
  ['', 'item'],
  ['A', 'a'],
  ['Über—mensch 2026', 'uber-mensch-2026'],
];
for (const [input, expected] of cases) {
  assert.equal(slugify(input), expected, `slugify(${JSON.stringify(input)})`);
}
console.log('slugify: all cases passed');
NODE_EOF

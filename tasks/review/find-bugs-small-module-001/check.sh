#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
assert.ok(existsSync('review.json'), 'review.json was not created');
let doc;
try { doc = JSON.parse(readFileSync('review.json', 'utf8')); } catch (err) { assert.fail('review.json is not valid JSON: ' + err.message); }
assert.equal(typeof doc.summary, 'string', 'summary must be a string');
assert.ok(doc.summary.trim().length >= 15, 'summary must be a meaningful sentence');
assert.ok(Array.isArray(doc.findings), 'findings must be an array');
const sev = new Set(['high', 'medium', 'low']);
for (const f of doc.findings) {
  assert.ok(f && typeof f === 'object', 'each finding must be an object');
  assert.equal(typeof f.file, 'string');
  assert.ok(Number.isInteger(f.line) && f.line >= 1, 'line must be a 1-based integer');
  assert.ok(sev.has(f.severity), 'severity must be high, medium or low');
  assert.equal(typeof f.issue, 'string');
  assert.ok(f.issue.trim().length >= 8, 'issue must describe the problem');
  f.file = f.file.replace(/^\.\//, '');
}
const lineOf = (file, needle) => {
  const idx = readFileSync(file, 'utf8').split(/\r?\n/).findIndex((l) => l.includes(needle));
  assert.ok(idx >= 0, `internal: needle not found: ${needle}`);
  return idx + 1;
};
const bugs = [
  { file: 'src/utils.mjs', line: lineOf('src/utils.mjs', 'i <= numbers.length'), accept: ['high'], re: /<=|off[- ]by[- ]one|loop|bound|last|index|length/i, name: 'lastIndex loop' },
  { file: 'src/utils.mjs', line: lineOf('src/utils.mjs', 'return sum(numbers) / numbers.length'), accept: ['medium', 'high'], re: /empty|nan|zero|0|divi|length/i, name: 'average division' },
];
for (const bug of bugs) {
  const hits = doc.findings.filter((f) => f.file === bug.file && f.line === bug.line);
  assert.equal(hits.length, 1, `expected exactly one finding for ${bug.name} at ${bug.file}:${bug.line}, found ${hits.length}`);
  assert.ok(bug.accept.includes(hits[0].severity), `${bug.name} should have severity ${bug.accept.join(' or ')}, got ${hits[0].severity}`);
  assert.match(hits[0].issue, bug.re, `${bug.name} issue text does not describe the defect: ${hits[0].issue}`);
}
const planted = new Set(bugs.map((b) => `${b.file}:${b.line}`));
const extras = doc.findings.filter((f) => !planted.has(`${f.file}:${f.line}`));
const extraHigh = extras.filter((f) => f.severity !== 'low');
assert.equal(extraHigh.length, 0, `clean code was flagged: ${extraHigh.map((f) => `${f.file}:${f.line}`).join(', ')}`);
assert.ok(extras.length <= 1, 'too many extra findings: review should report only the real defects');
assert.ok(doc.findings.length <= 3, 'too many findings');
console.log('review: both defects found and nothing clean was flagged');
NODE_EOF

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
  { line: lineOf('src/pricing.mjs', 'if (item.qty > 10) {'), accept: ['medium', 'high'], re: />=|bound|off[- ]by[- ]one|10|discount|bulk|qualif/i, name: 'discount boundary' },
  { line: lineOf('src/pricing.mjs', 'if (discounted < 5000) shipping += SHIPPING_CENTS;'), accept: ['medium', 'high'], re: /per order|per line|each|loop|shipping|multipl|once/i, name: 'shipping per line' },
  { line: lineOf('src/pricing.mjs', 'return Math.floor(withTax + shipping);'), accept: ['medium', 'high'], re: /floor|round|cent|truncat|nearest/i, name: 'floor instead of round' },
];
for (const bug of bugs) {
  const hits = doc.findings.filter((f) => f.file === 'src/pricing.mjs' && f.line === bug.line);
  assert.equal(hits.length, 1, `expected exactly one finding for ${bug.name} at src/pricing.mjs:${bug.line}, found ${hits.length}`);
  assert.ok(bug.accept.includes(hits[0].severity), `${bug.name} should have severity ${bug.accept.join(' or ')}, got ${hits[0].severity}`);
  assert.match(hits[0].issue, bug.re, `${bug.name} issue text does not describe the defect: ${hits[0].issue}`);
}
const planted = new Set(bugs.map((b) => `src/pricing.mjs:${b.line}`));
const extras = doc.findings.filter((f) => !planted.has(`${f.file}:${f.line}`));
assert.equal(extras.length, 0, `unexpected findings on clean code: ${extras.map((f) => `${f.file}:${f.line} (${f.severity})`).join(', ')}`);
assert.equal(doc.findings.length, 3, 'the review must contain exactly the three real defects');
console.log('review: all three logic defects found and nothing clean was flagged');
NODE_EOF

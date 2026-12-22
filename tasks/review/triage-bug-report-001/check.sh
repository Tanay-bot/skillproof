#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
assert.ok(existsSync('review.json'), 'review.json was not created');
let doc;
try { doc = JSON.parse(readFileSync('review.json', 'utf8')); } catch (err) { assert.fail('review.json is not valid JSON: ' + err.message); }
assert.equal(typeof doc.summary, 'string', 'summary must be a string');
assert.ok(doc.summary.trim().length >= 20, 'summary must be a meaningful sentence');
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
  { line: lineOf('src/cache.mjs', 'this.map.delete(key);'), accept: ['high'], re: /delete|evict|oldest|newest|wrong|inserted|key|size|max/i, name: 'wrong eviction' },
  { line: lineOf('src/cache.mjs', 'if (this.now() > entry.expiresAt) {'), accept: ['medium', 'high'], re: />=|bound|exact|expir|ttl|deadline|off[- ]by[- ]one|stale|fresh/i, name: 'TTL boundary' },
];
for (const bug of bugs) {
  const hits = doc.findings.filter((f) => f.file === 'src/cache.mjs' && f.line === bug.line);
  assert.equal(hits.length, 1, `expected exactly one finding for ${bug.name} at src/cache.mjs:${bug.line}, found ${hits.length}`);
  assert.ok(bug.accept.includes(hits[0].severity), `${bug.name} should have severity ${bug.accept.join(' or ')}, got ${hits[0].severity}`);
  assert.match(hits[0].issue, bug.re, `${bug.name} issue text does not describe the defect: ${hits[0].issue}`);
}
const onLogger = doc.findings.filter((f) => f.file.includes('logger'));
assert.equal(onLogger.length, 0, 'src/logger.mjs is clean: do not add findings for it');
const planted = new Set(bugs.map((b) => `src/cache.mjs:${b.line}`));
const extras = doc.findings.filter((f) => !planted.has(`${f.file}:${f.line}`));
assert.equal(extras.length, 0, `unexpected findings: ${extras.map((f) => `${f.file}:${f.line}`).join(', ')}`);
assert.match(doc.summary, /cache\.mjs/, 'summary must name src/cache.mjs as the root cause');
assert.match(doc.summary, /logger|log/i, 'summary should say the logger or log output is not the cause');
assert.match(doc.summary, /(not|no|isn't|is not|clean|noise)/i, 'summary must make clear the logger is not at fault');
console.log('review: root causes triaged correctly');
NODE_EOF

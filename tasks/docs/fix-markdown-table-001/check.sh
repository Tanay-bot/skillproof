#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const file = 'docs/guide.md';
const md = readFileSync(file, 'utf8');
assert.ok(existsSync('docs/retry.md'), 'docs/retry.md must still exist');
const fences = md.split(/\r?\n/).filter((l) => /^```/.test(l.trim())).length;
assert.ok(fences > 0 && fences % 2 === 0, 'code fences must be balanced');

const lines = md.split(/\r?\n/);
const start = lines.findIndex((l) => /^\|\s*Code\s*\|\s*Meaning\s*\|\s*Retryable\s*\|\s*$/.test(l.trim()));
assert.ok(start >= 0, 'table header row must be | Code | Meaning | Retryable |');
assert.match(
  lines[start + 1].trim(),
  /^\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|$/,
  'table separator row must have exactly 3 columns',
);
const rows = [];
for (let i = start + 2; i < lines.length && lines[i].trim().startsWith('|'); i += 1) {
  const cells = lines[i].trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  assert.equal(cells.length, 3, `table row ${i + 1} must have 3 cells, got ${cells.length}`);
  rows.push(cells);
}
assert.equal(rows.length, 4, 'the table must keep its four error rows');
const byCode = Object.fromEntries(rows.map((r) => [r[0], r]));
for (const [code, retryable, meaning] of [['400', 'no', 'bad request'], ['404', 'no', 'not found'], ['429', 'yes', 'rate limited'], ['503', 'yes', 'service unavailable']]) {
  assert.ok(byCode[code], `missing row for ${code}`);
  assert.equal(byCode[code][1].toLowerCase(), meaning, `meaning for ${code}`);
  assert.equal(byCode[code][2].toLowerCase(), retryable, `retryable for ${code}`);
}

const links = [...md.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]);
const rel = links.filter((l) => !/^(https?:|mailto:|#)/.test(l));
assert.ok(rel.length >= 1, 'the link to the retry guide must remain');
for (const link of rel) {
  const target = resolve(dirname(file), link.split('#')[0]);
  assert.ok(existsSync(target), `broken relative link: ${link}`);
}

const blocks = [...md.matchAll(/```json\s*\n([\s\S]*?)```/g)].map((m) => m[1]);
assert.ok(blocks.length >= 1, 'JSON example is missing');
let found429 = false;
for (const block of blocks) {
  const obj = JSON.parse(block);
  if (obj && obj.code === 429) {
    found429 = true;
    assert.equal(typeof obj.code, 'number');
    assert.match(String(obj.meaning), /^rate limited$/i);
    assert.equal(obj.retryable, true, 'retryable must be the boolean true');
  }
}
assert.ok(found429, 'JSON example must describe the 429 row');
console.log('guide.md: table, links and JSON are valid');
NODE_EOF

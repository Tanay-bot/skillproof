#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { daysBetween, addBusinessDays, isLeapYear } from './src/dates.mjs';

// 1. Behavior must match the original code.
assert.equal(daysBetween('2026-12-18', '2026-12-21'), 3);
assert.equal(daysBetween('2026-12-21', '2026-12-18'), -3);
assert.equal(daysBetween('2026-01-01', '2026-01-01'), 0);
assert.equal(addBusinessDays('2026-12-18', 1), '2026-12-21');
assert.equal(addBusinessDays('2026-12-18', 3), '2026-12-23');
assert.equal(addBusinessDays('2026-12-21', -1), '2026-12-18');
assert.equal(addBusinessDays('2026-12-19', 1), '2026-12-21');
assert.equal(addBusinessDays('2026-12-18', 0), '2026-12-18');
assert.equal(isLeapYear(2024), true);
assert.equal(isLeapYear(2026), false);
assert.equal(isLeapYear(1900), false);
assert.equal(isLeapYear(2000), true);
assert.equal(isLeapYear(2100), false);

// 2. Executable code must be unchanged (comments may change).
const src = readFileSync('src/dates.mjs', 'utf8');
const strip = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/\s*\/\/.*$/, '').trim())
    .filter(Boolean)
    .join('\n');
const expected = `export function daysBetween(aIso, bIso) {
const a = Date.parse(\`\${aIso}T00:00:00Z\`);
const b = Date.parse(\`\${bIso}T00:00:00Z\`);
return Math.round((b - a) / 86400000);
}
export function addBusinessDays(isoDate, n) {
const date = new Date(\`\${isoDate}T00:00:00Z\`);
const step = n >= 0 ? 1 : -1;
let remaining = Math.abs(Math.trunc(n));
while (remaining > 0) {
date.setUTCDate(date.getUTCDate() + step);
const day = date.getUTCDay();
if (day !== 0 && day !== 6) remaining -= 1;
}
return date.toISOString().slice(0, 10);
}
export function isLeapYear(year) {
return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}`;
assert.equal(strip(src), expected, 'executable code in src/dates.mjs must not change');

// 3. Documentation must match the code.
const docs = {};
for (const m of src.matchAll(/\/\*\*([\s\S]*?)\*\/\s*export function (\w+)/g)) {
  docs[m[2]] = m[1].toLowerCase();
}
for (const name of ['daysBetween', 'addBusinessDays', 'isLeapYear']) {
  assert.ok(docs[name], `missing JSDoc for ${name}`);
}
assert.match(docs.daysBetween, /exclusive/, 'daysBetween docs must say the range is exclusive');
assert.match(docs.daysBetween, /negative/, 'daysBetween docs must mention negative results');
assert.doesNotMatch(docs.daysBetween, /inclusive of both/, 'daysBetween docs still contain the wrong claim');
assert.match(docs.addBusinessDays, /monday/, 'addBusinessDays docs must mention Monday');
assert.match(docs.addBusinessDays, /friday/, 'addBusinessDays docs must mention Friday');
assert.match(docs.addBusinessDays, /(weekend|saturday|sunday)/, 'addBusinessDays docs must say weekends are skipped');
assert.match(docs.addBusinessDays, /negative/, 'addBusinessDays docs must say n may be negative');
assert.doesNotMatch(docs.addBusinessDays, /counting saturday/, 'addBusinessDays docs still contain the wrong claim');
assert.match(docs.isLeapYear, /400/, 'isLeapYear docs must state the divisible-by-400 rule');
assert.match(docs.isLeapYear, /100/, 'isLeapYear docs must state the century rule');
assert.doesNotMatch(docs.isLeapYear, /divisible by 100 are leap years/, 'isLeapYear docs still contain the wrong claim');
console.log('dates docs: accurate and code unchanged');
NODE_EOF

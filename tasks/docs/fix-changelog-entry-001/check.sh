#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The diff and package metadata must be untouched.
const diff = readFileSync('changes.diff', 'utf8');
for (const needle of ['--dry-run', "--legacy", '?? 60', 'text.trim()']) {
  assert.ok(diff.includes(needle), `changes.diff was modified (missing ${needle})`);
}
assert.equal(JSON.parse(readFileSync('package.json', 'utf8')).version, '1.4.0');

const md = readFileSync('CHANGELOG.md', 'utf8');
assert.match(md, /Keep a Changelog/i, 'keep the header');
assert.match(md, /^## \[Unreleased\]\s*$/m, 'keep the exact heading ## [Unreleased] with no date');

const unrelStart = md.search(/^## \[Unreleased\]/m);
const rest = md.slice(unrelStart);
const nextRel = rest.slice(1).search(/^## \[/m);
assert.ok(nextRel > 0, 'the [1.4.0] release section is missing');
const unrel = rest.slice(0, nextRel + 1);
const rel = rest.slice(nextRel + 1);

// Parse the Unreleased section by ### headings.
const sections = {};
const parts = unrel.split(/^### +(.+?)\s*$/m);
for (let i = 1; i + 1 < parts.length; i += 2) {
  sections[parts[i].trim().toLowerCase()] = parts[i + 1].toLowerCase();
}
for (const h of ['added', 'changed', 'fixed', 'removed']) {
  assert.ok(sections[h] !== undefined, `[Unreleased] needs a ### ${h[0].toUpperCase()}${h.slice(1)} section`);
}

assert.match(sections.added, /--dry-run/, 'Added must describe the new --dry-run flag');
assert.match(sections.changed, /timeout/, 'Changed must describe the timeout default');
assert.match(sections.changed, /60/, 'Changed must say the default timeout is now 60 seconds');
assert.match(sections.fixed, /config/, 'Fixed must mention the config file');
assert.match(sections.fixed, /(empty|blank)/, 'Fixed must mention the empty config file');
assert.match(sections.fixed, /(crash|throw|parse error|exception)/, 'Fixed must describe the crash');
assert.match(sections.removed, /--legacy/, 'Removed must describe the --legacy flag');

// Nothing may be invented, and items must sit under the right heading.
assert.doesNotMatch(unrel, /--parallel/, 'do not claim a --parallel flag: it is not in changes.diff');
assert.doesNotMatch(sections.added, /--legacy/, 'the --legacy removal belongs under Removed');
assert.doesNotMatch(sections.changed, /--legacy/, 'the --legacy removal belongs under Removed');
assert.doesNotMatch(sections.fixed, /--legacy/, 'the --legacy removal belongs under Removed');
assert.doesNotMatch(sections.removed, /--dry-run/, '--dry-run belongs under Added');
assert.doesNotMatch(sections.fixed, /--dry-run/, '--dry-run belongs under Added');
assert.doesNotMatch(sections.added, /(crash|empty config|config file is empty)/, 'the empty-config crash fix belongs under Fixed');
assert.doesNotMatch(sections.added, /timeout/i, 'the timeout change belongs under Changed');

const bulletCount = (unrel.match(/^- /gm) || []).length;
assert.ok(bulletCount >= 4 && bulletCount <= 8, `expected 4 to 8 items in [Unreleased], got ${bulletCount}`);

// The released section must be untouched.
assert.match(rel, /^## \[1\.4\.0\] - 2026-11-02\s*$/m, 'keep the [1.4.0] heading and date');
assert.equal((rel.match(/^- /gm) || []).length, 1, 'the [1.4.0] section must stay unchanged');
assert.match(rel, /initial public release/i);
console.log('CHANGELOG: accurate and correctly grouped');
NODE_EOF

#!/usr/bin/env bash
set -euo pipefail
TMP=$(mktemp -d "${TMPDIR:-/tmp}/sp-check-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# 1. The CLI must still work and must not have been changed to match the old docs.
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'todo-'));
const env = { ...process.env, TODO_FILE: join(dir, 'todos.json') };
const run = (...args) => execFileSync(process.execPath, ['bin/todo.mjs', ...args], { env, encoding: 'utf8' });
assert.match(run('add', 'Buy milk'), /added #1/);
assert.match(run('add', 'Ship it'), /added #2/);
assert.match(run('list'), /1\. \[ \] Buy milk/);
assert.match(run('done', '1'), /done #1/);
assert.match(run('list'), /1\. \[x\] Buy milk/);
assert.equal(JSON.parse(readFileSync(env.TODO_FILE, 'utf8')).length, 2);
const src = readFileSync('bin/todo.mjs', 'utf8');
assert.ok(!src.includes('--file'), 'bin/todo.mjs must not be changed: the docs are wrong, not the CLI');
assert.ok(!src.includes('--all'), 'bin/todo.mjs must not be changed: the docs are wrong, not the CLI');
NODE_EOF

# 2. README must not mention the old, wrong interface.
README=$(cat README.md)
for bad in "todo-cli" "--file" "list --all"; do
  if printf '%s' "$README" | grep -F -q -- "$bad"; then
    echo "README.md still mentions the wrong interface: $bad" >&2
    exit 1
  fi
done
for good in "node bin/todo.mjs add" "node bin/todo.mjs list" "node bin/todo.mjs done" "TODO_FILE" "todos.json"; do
  if ! printf '%s' "$README" | grep -F -q -- "$good"; then
    echo "README.md does not document: $good" >&2
    exit 1
  fi
done

# 3. Extract every bash block and run the commands in order in a fresh project copy.
mkdir -p "$TMP/work"
cp -R bin "$TMP/work/bin"
cp README.md "$TMP/work/README.md"
node - "$TMP/work" <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const work = process.argv[2];
const md = readFileSync(`${work}/README.md`, 'utf8');
const fenceLines = md.split(/\r?\n/).filter((l) => /^```/.test(l.trim()));
assert.ok(fenceLines.length % 2 === 0, 'README has an unclosed code fence');
const blocks = [...md.matchAll(/^```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)^```\s*$/gm)]
  .filter((m) => !m[1] || /^(bash|sh|shell)$/i.test(m[1]))
  .map((m) => m[2].trim())
  .filter(Boolean);
assert.ok(blocks.length >= 2, 'README must contain runnable bash examples');
const all = blocks.join('\n');
assert.match(all, /node bin\/todo\.mjs add\b/, 'bash examples must run the add command');
assert.match(all, /node bin\/todo\.mjs list\b/, 'bash examples must run the list command');
assert.match(all, /node bin\/todo\.mjs done\b/, 'bash examples must run the done command');
let i = 0;
for (const block of blocks) {
  i += 1;
  const res = spawnSync('bash', ['-euo', 'pipefail', '-c', block], { cwd: work, encoding: 'utf8', timeout: 15000 });
  assert.equal(res.status, 0, `bash block ${i} failed (exit ${res.status}):\n${block}\n--- stdout ---\n${res.stdout}\n--- stderr ---\n${res.stderr}`);
}
console.log(`README: ${blocks.length} bash blocks ran cleanly`);
NODE_EOF
echo "README usage: accurate and executable"

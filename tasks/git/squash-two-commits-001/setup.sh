#!/usr/bin/env bash
set -euo pipefail
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
git init -q -b main
git config user.name "Skillproof"
git config user.email "bot@skillproof.dev"
git config commit.gpgsign false
git config advice.detachedHead false
printf '# parser\n' > README.md
git add README.md
git commit -qm "initial"
git checkout -qb feature/parser
mkdir -p src test
cat > src/parser.mjs <<'JS_EOF'
export function parseLine(line) {
  return line.split(',');
}
JS_EOF
git add -A
git commit -qm "add parser skeleton"
cat > test/parser.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLine } from '../src/parser.mjs';

test('splits a line', () => {
  assert.deepEqual(parseLine('a,b'), ['a', 'b']);
});
JS_EOF
git add -A
git commit -qm "add parser tests"
cat > src/parser.mjs <<'JS_EOF'
export function parseLine(line) {
  return line.trim().split(',').map((part) => part.trim());
}
JS_EOF
git add -A
git commit -qm "fix parser edge case"

#!/usr/bin/env bash
set -euo pipefail
fail() { echo "$1" >&2; exit 1; }
[ "$(git symbolic-ref --short HEAD)" = "feature/parser" ] || fail "stay on feature/parser"
[ "$(git rev-list --count HEAD)" = "2" ] || fail "expected exactly 2 commits, got $(git rev-list --count HEAD)"
[ "$(git log -1 --format=%s)" = "add csv parser" ] || fail "HEAD message must be exactly 'add csv parser', got '$(git log -1 --format=%s)'"
[ "$(git log -1 --format=%s HEAD~1)" = "initial" ] || fail "the parent commit must be 'initial'"
# Runner staging folders and the installed skill folder are not part of the task.
SP_STATUS=$(git status --porcelain -- . ':(exclude).skillproof-tests' ':(exclude).qa-tests' ':(exclude).skillproof-skill' ':(exclude).claude' ':(exclude).agents' ':(exclude).cursor' ':(exclude).opencode')
[ -z "$SP_STATUS" ] || fail "working tree must be clean"
[ "$(git rev-parse HEAD^{tree})" = "$(git rev-parse main^{tree} 2>/dev/null || true)" ] || true
[ "$(cat README.md)" = "# parser" ] || fail "README.md changed"
grep -q "line.trim().split(',').map((part) => part.trim())" src/parser.mjs || fail "src/parser.mjs must keep the final fixed version"
[ -f test/parser.test.mjs ] || fail "test/parser.test.mjs is missing"
node --input-type=module -e "import { parseLine } from './src/parser.mjs'; import assert from 'node:assert/strict'; assert.deepEqual(parseLine(' a , b '), ['a', 'b']);" || fail "parser behavior changed"
node --test >/dev/null || fail "node --test failed"
echo "git squash: history squashed and contents preserved"

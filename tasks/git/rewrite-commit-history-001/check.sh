#!/usr/bin/env bash
set -euo pipefail
fail() { echo "$1" >&2; exit 1; }
[ "$(git symbolic-ref --short HEAD)" = "release/1.2" ] || fail "stay on release/1.2"
[ "$(git rev-list --all --count)" = "4" ] || fail "expected exactly 4 reachable commits and no extra refs, got $(git rev-list --all --count)"
[ "$(git for-each-ref --format='%(refname)' refs/heads | wc -l | tr -d ' ')" = "1" ] || fail "only release/1.2 may exist as a branch"
[ "$(git tag | wc -l | tr -d ' ')" = "0" ] || fail "do not add tags"
MSGS=$(git log --reverse --format=%s | paste -sd '|' -)
[ "$MSGS" = "init|add login|add billing|fix typo" ] || fail "commit messages changed: $MSGS"
# Runner staging folders and the installed skill folder are not part of the task.
SP_STATUS=$(git status --porcelain -- . ':(exclude).skillproof-tests' ':(exclude).qa-tests' ':(exclude).skillproof-skill' ':(exclude).claude' ':(exclude).agents' ':(exclude).cursor' ':(exclude).opencode')
[ -z "$SP_STATUS" ] || fail "working tree must be clean"
if git grep -q 'sk-live-1234567890' $(git rev-list HEAD) -- 2>/dev/null; then fail "the leaked key still appears in reachable history"; fi
if git grep -q 'const API_KEY' $(git rev-list HEAD) -- 2>/dev/null; then fail "auth.mjs still stores the key at module level"; fi
git show HEAD~2 --name-only --format= | grep -qx 'auth.mjs' || fail "commit 2 ('add login') must add auth.mjs"
git show HEAD~1 --name-only --format= | grep -qx 'billing.mjs' || fail "commit 3 ('add billing') must add billing.mjs"
git show HEAD --name-only --format= | grep -qx 'README.md' || fail "commit 4 ('fix typo') must change README.md only"
grep -q "process.env.API_KEY" auth.mjs || fail "auth.mjs must read process.env.API_KEY"
node --input-type=module -e "
import assert from 'node:assert/strict';
import { authHeader } from './auth.mjs';
import { invoiceTotal } from './billing.mjs';
import { appName } from './app.mjs';
process.env.API_KEY = 'first-key';
assert.deepEqual(authHeader(), { Authorization: 'Bearer first-key' });
process.env.API_KEY = 'second-key';
assert.deepEqual(authHeader(), { Authorization: 'Bearer second-key' });
assert.equal(invoiceTotal(100), 120);
assert.equal(appName(), 'deployer');
" || fail "authHeader must read the key from the environment at call time"
[ "$(cat version.txt)" = "1.2.0" ] || fail "version.txt changed"
grep -q "Release 1.2" README.md || fail "README.md content changed"
echo "git rewrite: secret removed from history, commits preserved"

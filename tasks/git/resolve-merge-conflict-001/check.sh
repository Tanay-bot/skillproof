#!/usr/bin/env bash
set -euo pipefail
fail() { echo "$1" >&2; exit 1; }
if git rev-parse -q --verify MERGE_HEAD >/dev/null 2>&1; then fail "the merge is still in progress: complete the merge commit"; fi
[ "$(git symbolic-ref --short HEAD)" = "feature/tuning" ] || fail "stay on feature/tuning"
[ "$(git cat-file -p HEAD | grep -c '^parent ')" = "2" ] || fail "HEAD must be a merge commit with two parents"
git merge-base --is-ancestor main HEAD || fail "main must be merged into feature/tuning"
# Runner staging folders and the installed skill folder are not part of the task.
SP_STATUS=$(git status --porcelain -- . ':(exclude).skillproof-tests' ':(exclude).qa-tests' ':(exclude).skillproof-skill' ':(exclude).claude' ':(exclude).agents' ':(exclude).cursor' ':(exclude).opencode')
[ -z "$SP_STATUS" ] || fail "working tree must be clean"
if grep -R -n -E '^(<<<<<<<|=======|>>>>>>>)( |$)' --exclude-dir=.git . >/dev/null 2>&1; then fail "conflict markers remain"; fi
node --input-type=module -e "
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coreFeature, tuned, safe } from './lib/features.mjs';
const cfg = JSON.parse(readFileSync('config.json', 'utf8'));
assert.deepEqual(cfg, { retries: 5, timeout: 60, mode: 'fast', region: 'eu', telemetry: true });
assert.equal(coreFeature(), 'core-v1');
assert.equal(tuned(), 'tuned');
assert.equal(safe(), 'safe');
" || fail "resolved files do not match the required result"
node --test >/dev/null || fail "node --test failed"
git show HEAD:config.json | grep -q '"telemetry": true' || fail "the merge commit must contain the resolved config.json"
echo "git merge: conflict resolved and merge committed"

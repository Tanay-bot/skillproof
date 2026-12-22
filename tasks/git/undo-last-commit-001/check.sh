#!/usr/bin/env bash
set -euo pipefail
fail() { echo "$1" >&2; exit 1; }
[ "$(git rev-list --count HEAD)" = "2" ] || fail "expected exactly 2 commits, got $(git rev-list --count HEAD)"
[ "$(git log -1 --format=%s)" = "add b" ] || fail "latest commit must be 'add b', got '$(git log -1 --format=%s)'"
[ "$(git log -2 --format=%s | tail -1)" = "add a" ] || fail "first commit must be 'add a'"
if ! git diff --cached --quiet; then fail "the index must be empty (nothing staged)"; fi
[ -f a.txt ] || fail "a.txt is missing"
[ -f b.txt ] || fail "b.txt is missing"
[ -f c.txt ] || fail "c.txt is missing"
[ "$(cat a.txt)" = "one-updated" ] || fail "a.txt must still contain one-updated"
[ "$(tr -d '\r' < a.txt)" = "one-updated" ] || fail "a.txt must still contain one-updated"
[ "$(git show HEAD:a.txt)" = "one" ] || fail "HEAD must still contain the old a.txt"
[ "$(cat b.txt)" = "two" ] || fail "b.txt must still contain two"
[ "$(cat c.txt)" = "three" ] || fail "c.txt must contain three"
if git ls-files --error-unmatch c.txt >/dev/null 2>&1; then fail "c.txt must be untracked, not tracked"; fi
if git diff --quiet -- a.txt; then fail "a.txt must show as modified in the working tree"; fi
# Runner staging folders and the installed skill folder are not part of the task.
STATUS=$(git status --porcelain -- . ':(exclude).skillproof-tests' ':(exclude).qa-tests' ':(exclude).skillproof-skill' ':(exclude).claude' ':(exclude).agents' ':(exclude).cursor' ':(exclude).opencode')
BAD=$(printf '%s\n' "$STATUS" | grep -v -E '^( M a\.txt|\?\? c\.txt)$' || true)
[ -z "$BAD" ] || fail "unexpected working tree state: $BAD"
echo "git undo: history and working tree are correct"

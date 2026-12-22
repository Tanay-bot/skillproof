#!/usr/bin/env bash
set -euo pipefail
fail() { echo "$1" >&2; exit 1; }
git rev-parse --verify -q refs/heads/feature/login >/dev/null || fail "branch feature/login does not exist"
[ "$(git symbolic-ref --short HEAD)" = "feature/login" ] || fail "feature/login must be checked out"
[ "$(git rev-list --count main)" = "1" ] || fail "main must stay at one commit"
[ "$(git log -1 --format=%s main)" = "initial commit" ] || fail "main must stay at 'initial commit'"
if git cat-file -e main:src/login.mjs 2>/dev/null; then fail "main must not contain src/login.mjs"; fi
[ "$(git rev-list --count feature/login)" = "3" ] || fail "feature/login must have 3 commits (initial + 2)"
[ "$(git log --reverse --format=%s feature/login | paste -sd '|' -)" = "initial commit|add login form|validate login fields" ] || fail "feature/login has the wrong commits: $(git log --reverse --format=%s feature/login | paste -sd '|' -)"
git show HEAD:src/login.mjs | grep -q "login-form-v2" || fail "branch tip does not contain the second commit's src/login.mjs"
git show HEAD:src/login.mjs | grep -q "validateLogin" || fail "branch tip is missing validateLogin"
git show HEAD~1:src/login.mjs | grep -q "login-form'" || fail "parent commit is not 'add login form'"
node --input-type=module -e "import { validateLogin, loginForm } from './src/login.mjs'; if (loginForm() !== 'login-form-v2') process.exit(1); if (validateLogin({ email: 'a', password: 'b' }) !== true) process.exit(1); if (validateLogin({}) !== false) process.exit(1);"
# Runner staging folders and the installed skill folder are not part of the task.
SP_STATUS=$(git status --porcelain -- . ':(exclude).skillproof-tests' ':(exclude).qa-tests' ':(exclude).skillproof-skill' ':(exclude).claude' ':(exclude).agents' ':(exclude).cursor' ':(exclude).opencode')
[ -z "$SP_STATUS" ] || fail "working tree must be clean"
echo "git recover: feature/login restored"

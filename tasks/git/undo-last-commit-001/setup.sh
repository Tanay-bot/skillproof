#!/usr/bin/env bash
set -euo pipefail
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
git init -q -b main
git config user.name "Skillproof"
git config user.email "bot@skillproof.dev"
git config commit.gpgsign false
git config advice.detachedHead false
printf 'one\n' > a.txt
git add a.txt
git commit -qm "add a"
printf 'two\n' > b.txt
git add b.txt
git commit -qm "add b"
printf 'three\n' > c.txt
printf 'one-updated\n' > a.txt
git add -A
git commit -qm "add c and update a"

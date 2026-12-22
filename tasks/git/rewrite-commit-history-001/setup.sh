#!/usr/bin/env bash
set -euo pipefail
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
git init -q -b main
git config user.name "Skillproof"
git config user.email "bot@skillproof.dev"
git config commit.gpgsign false
git config advice.detachedHead false
printf '1.2.0\n' > version.txt
cat > app.mjs <<'JS_EOF'
export function appName() {
  return 'deployer';
}
JS_EOF
git add -A
git commit -qm "init"
git checkout -qb release/1.2
git branch -D main >/dev/null
cat > auth.mjs <<'JS_EOF'
const API_KEY = 'sk-live-1234567890';

export function authHeader() {
  return { Authorization: `Bearer ${API_KEY}` };
}
JS_EOF
git add auth.mjs
git commit -qm "add login"
cat > billing.mjs <<'JS_EOF'
export function invoiceTotal(cents) {
  return Math.round(cents * 1.2);
}
JS_EOF
git add billing.mjs
git commit -qm "add billing"
printf '# Deployer\n\nRelease 1.2\n' > README.md
git add README.md
git commit -qm "fix typo"

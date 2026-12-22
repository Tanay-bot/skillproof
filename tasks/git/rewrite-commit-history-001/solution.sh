#!/usr/bin/env bash
set -euo pipefail
TIP=$(git rev-parse HEAD)
git reset -q --hard HEAD~3
git checkout -q "$TIP" -- auth.mjs billing.mjs README.md
git reset -q
cat > auth.mjs <<'JS_EOF'
export function authHeader() {
  return { Authorization: `Bearer ${process.env.API_KEY}` };
}
JS_EOF
git add auth.mjs
git commit -qm "add login"
git add billing.mjs
git commit -qm "add billing"
git add README.md
git commit -qm "fix typo"

#!/usr/bin/env bash
set -euo pipefail
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
git init -q -b main
git config user.name "Skillproof"
git config user.email "bot@skillproof.dev"
git config commit.gpgsign false
git config advice.detachedHead false
printf '# app\n' > README.md
git add README.md
git commit -qm "initial commit"
git checkout -qb feature/login
mkdir -p src
printf "export function loginForm() {\n  return 'login-form';\n}\n" > src/login.mjs
git add src/login.mjs
git commit -qm "add login form"
printf "export function loginForm() {\n  return 'login-form-v2';\n}\nexport function validateLogin(fields) {\n  return Boolean(fields && fields.email && fields.password);\n}\n" > src/login.mjs
git add src/login.mjs
git commit -qm "validate login fields"
git checkout -q main
git branch -D feature/login >/dev/null

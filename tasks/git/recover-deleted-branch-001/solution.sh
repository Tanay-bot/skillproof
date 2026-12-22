#!/usr/bin/env bash
set -euo pipefail
SHA=$(git reflog --format='%H %gs' | awk '/commit: validate login fields/ { print $1; exit }')
if [ -z "$SHA" ]; then
  echo "could not find the commit in the reflog" >&2
  exit 1
fi
git branch feature/login "$SHA"
git checkout -q feature/login

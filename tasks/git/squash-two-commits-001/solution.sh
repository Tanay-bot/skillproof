#!/usr/bin/env bash
set -euo pipefail
git reset --soft HEAD~3
git commit -qm "add csv parser"

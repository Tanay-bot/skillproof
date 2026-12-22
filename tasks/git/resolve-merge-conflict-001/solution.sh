#!/usr/bin/env bash
set -euo pipefail
cat > config.json <<'JSON_EOF'
{
  "retries": 5,
  "timeout": 60,
  "mode": "fast",
  "region": "eu",
  "telemetry": true
}
JSON_EOF
cat > lib/features.mjs <<'JS_EOF'
export function coreFeature() {
  return 'core-v1';
}

export function safe() {
  return 'safe';
}

export function tuned() {
  return 'tuned';
}
JS_EOF
git add config.json lib/features.mjs
git commit -q --no-edit

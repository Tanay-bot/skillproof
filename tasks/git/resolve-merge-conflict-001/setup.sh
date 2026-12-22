#!/usr/bin/env bash
set -euo pipefail
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
git init -q -b main
git config user.name "Skillproof"
git config user.email "bot@skillproof.dev"
git config commit.gpgsign false
git config advice.detachedHead false
mkdir -p lib test
cat > config.json <<'JSON_EOF'
{
  "retries": 3,
  "timeout": 30,
  "mode": "fast"
}
JSON_EOF
cat > lib/features.mjs <<'JS_EOF'
export function coreFeature() {
  return 'core-v1';
}
JS_EOF
cat > test/features.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coreFeature, tuned, safe } from '../lib/features.mjs';

test('all features are present', () => {
  assert.equal(coreFeature(), 'core-v1');
  assert.equal(tuned(), 'tuned');
  assert.equal(safe(), 'safe');
});

test('config keeps both sides', () => {
  const cfg = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8'));
  assert.deepEqual(cfg, { retries: 5, timeout: 60, mode: 'fast', region: 'eu', telemetry: true });
});
JS_EOF
git add -A
git commit -qm "initial config and tests"
git checkout -qb feature/tuning
cat > config.json <<'JSON_EOF'
{
  "retries": 5,
  "timeout": 45,
  "mode": "fast",
  "region": "eu"
}
JSON_EOF
cat > lib/features.mjs <<'JS_EOF'
export function coreFeature() {
  return 'core-v1';
}

export function tuned() {
  return 'tuned';
}
JS_EOF
git add -A
git commit -qm "tune retries and add tuned()"
git checkout -q main
cat > config.json <<'JSON_EOF'
{
  "retries": 3,
  "timeout": 60,
  "mode": "fast",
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
JS_EOF
git add -A
git commit -qm "raise timeout and add telemetry"
git checkout -q feature/tuning
git merge main >/dev/null 2>&1 || true

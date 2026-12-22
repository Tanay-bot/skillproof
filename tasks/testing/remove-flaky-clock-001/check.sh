#!/usr/bin/env bash
set -euo pipefail
TMP=$(mktemp -d "${TMPDIR:-/tmp}/sp-check-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# 1. src/token.mjs must still behave per SPEC.md.
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { expiresAt, isExpired, createToken } from './src/token.mjs';
assert.equal(expiresAt(1000, 60), 61000);
assert.equal(expiresAt(1000), 901000);
assert.equal(isExpired(1000, 999), false);
assert.equal(isExpired(1000, 1000), true);
assert.equal(isExpired(1000, 1001), true);
let t = 100;
const token = createToken(5, () => t);
assert.equal(token.expiresAt, 5100);
assert.equal(token.isExpired(), false);
t = 5100;
assert.equal(token.isExpired(), true);
console.log('token: canonical checks passed');
NODE_EOF

# 2. Tests must not touch the real clock or real timers.
if grep -R -n -E 'Date\.now\(|new Date\(\)|setTimeout\(|setInterval\(|performance\.now\(' test/ >/dev/null 2>&1; then
  echo "test/ must not use the real clock or real timers (Date.now, new Date(), setTimeout, setInterval, performance.now)" >&2
  grep -R -n -E 'Date\.now\(|new Date\(\)|setTimeout\(|setInterval\(|performance\.now\(' test/ >&2 || true
  exit 1
fi
if grep -R -n -E '\.(skip|todo|only)\(' test/ >/dev/null 2>&1; then
  echo "tests must not be skipped, disabled or focused" >&2
  exit 1
fi
COUNT=$(cat test/*.mjs | grep -c -E '(^|[^a-zA-Z.])test\(' || true)
if [ "$COUNT" -lt 5 ]; then
  echo "expected at least 5 tests, found $COUNT" >&2
  exit 1
fi
node --test >/dev/null

# 3. Mutants: tests must catch a wrong boundary and a never-expiring token.
run_mutant() {
  local name="$1" body="$2"
  mkdir -p "$TMP/$name/src" "$TMP/$name/test"
  cp test/*.mjs "$TMP/$name/test/"
  printf '%s\n' "$body" > "$TMP/$name/src/token.mjs"
  if (cd "$TMP/$name" && node --test >/dev/null 2>&1); then
    echo "tests passed against mutant '$name': they do not pin the behavior" >&2
    exit 1
  fi
}
run_mutant boundary 'export const DEFAULT_TTL_SECONDS = 900;
export function expiresAt(nowMs, ttlSeconds = DEFAULT_TTL_SECONDS) { return nowMs + ttlSeconds * 1000; }
export function isExpired(expiresAtMs, nowMs) { return nowMs > expiresAtMs; }
export function createToken(ttlSeconds = DEFAULT_TTL_SECONDS, now = () => Date.now()) { const issuedAt = now(); const exp = expiresAt(issuedAt, ttlSeconds); return { issuedAt, expiresAt: exp, isExpired: (at = now()) => isExpired(exp, at) }; }'
run_mutant never 'export const DEFAULT_TTL_SECONDS = 900;
export function expiresAt(nowMs, ttlSeconds = DEFAULT_TTL_SECONDS) { return nowMs + ttlSeconds * 1000; }
export function isExpired() { return false; }
export function createToken(ttlSeconds = DEFAULT_TTL_SECONDS, now = () => Date.now()) { const issuedAt = now(); const exp = expiresAt(issuedAt, ttlSeconds); return { issuedAt, expiresAt: exp, isExpired: () => false }; }'
echo "token tests: fast, deterministic and effective"

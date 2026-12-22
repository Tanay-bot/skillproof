#!/usr/bin/env bash
set -euo pipefail
mkdir -p src test
cat > package.json <<'JSON_EOF'
{ "name": "token", "private": true, "type": "module", "scripts": { "test": "node --test" } }
JSON_EOF
cat > SPEC.md <<'MD_EOF'
# Token spec

- `expiresAt(nowMs, ttlSeconds = 900)` returns `nowMs + ttlSeconds * 1000`.
- `isExpired(expiresAtMs, nowMs)` is `true` when `nowMs >= expiresAtMs`. A token is already expired at the exact deadline.
- `createToken(ttlSeconds = 900, now = () => Date.now())` returns `{ issuedAt, expiresAt, isExpired(at = now()) }`. Pass a fake `now` function to control time in tests.
MD_EOF
cat > src/token.mjs <<'JS_EOF'
export const DEFAULT_TTL_SECONDS = 900;

export function expiresAt(nowMs, ttlSeconds = DEFAULT_TTL_SECONDS) {
  return nowMs + ttlSeconds * 1000;
}

export function isExpired(expiresAtMs, nowMs) {
  return nowMs >= expiresAtMs;
}

export function createToken(ttlSeconds = DEFAULT_TTL_SECONDS, now = () => Date.now()) {
  const issuedAt = now();
  const exp = expiresAt(issuedAt, ttlSeconds);
  return {
    issuedAt,
    expiresAt: exp,
    isExpired: (at = now()) => isExpired(exp, at),
  };
}
JS_EOF
cat > test/token.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { expiresAt, isExpired, createToken } from '../src/token.mjs';

test('expiresAt adds the ttl in seconds', () => {
  const now = Date.now();
  assert.equal(expiresAt(now, 60), now + 60000);
});

test('a new token is not expired right away', () => {
  const token = createToken(30);
  assert.equal(token.isExpired(), false);
});

test('a token expires after its ttl (real wait)', async () => {
  const token = createToken(0.03);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(token.isExpired(), true);
});

test('isExpired is false at the exact deadline', () => {
  assert.equal(isExpired(1000, 1000), false);
});

test('createToken uses the injected clock', () => {
  let t = 5000;
  const token = createToken(10, () => t);
  assert.equal(token.expiresAt, 15000);
  t = 15000;
  assert.equal(token.isExpired(), true);
});
JS_EOF

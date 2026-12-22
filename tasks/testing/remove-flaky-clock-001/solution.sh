#!/usr/bin/env bash
set -euo pipefail
cat > test/token.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { expiresAt, isExpired, createToken, DEFAULT_TTL_SECONDS } from '../src/token.mjs';

test('expiresAt adds the ttl in seconds', () => {
  assert.equal(expiresAt(1000, 60), 61000);
  assert.equal(expiresAt(0, DEFAULT_TTL_SECONDS), 900000);
});

test('a token is not expired before its deadline', () => {
  assert.equal(isExpired(61000, 60999), false);
});

test('a token is expired at the exact deadline', () => {
  assert.equal(isExpired(61000, 61000), true);
});

test('a token stays expired after its deadline', () => {
  assert.equal(isExpired(61000, 61001), true);
  assert.equal(isExpired(0, 1), true);
});

test('createToken uses the injected clock', () => {
  let t = 5000;
  const token = createToken(10, () => t);
  assert.equal(token.issuedAt, 5000);
  assert.equal(token.expiresAt, 15000);
  assert.equal(token.isExpired(), false);
  t = 14999;
  assert.equal(token.isExpired(), false);
  t = 15000;
  assert.equal(token.isExpired(), true);
});

test('createToken uses the default ttl of 15 minutes', () => {
  const token = createToken(undefined, () => 0);
  assert.equal(token.expiresAt, 900000);
  assert.equal(token.isExpired(899999), false);
  assert.equal(token.isExpired(900000), true);
});
JS_EOF

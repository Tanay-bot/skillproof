#!/usr/bin/env bash
set -euo pipefail
cat > test/invoice.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, lineTotal } from '../src/invoice.mjs';

test('formats thousands with a comma', () => {
  assert.equal(formatMoney(123450), '$1,234.50');
});

test('formats zero', () => {
  assert.equal(formatMoney(0), '$0.00');
});

test('pads cents', () => {
  assert.equal(formatMoney(5), '$0.05');
  assert.equal(formatMoney(99), '$0.99');
});

test('puts the minus sign before the dollar sign', () => {
  assert.equal(formatMoney(-500), '-$5.00');
});

test('formats millions', () => {
  assert.equal(formatMoney(100000000), '$1,000,000.00');
});

test('computes a line total without tax', () => {
  assert.equal(lineTotal({ priceCents: 250, qty: 3 }), 750);
});

test('computes a line total with tax, rounded to the nearest cent', () => {
  assert.equal(lineTotal({ priceCents: 999, qty: 2, taxPct: 8.25 }), 2163);
});
JS_EOF

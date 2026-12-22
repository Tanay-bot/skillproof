#!/usr/bin/env bash
set -euo pipefail
mkdir -p src test
cat > package.json <<'JSON_EOF'
{ "name": "invoice", "private": true, "type": "module", "scripts": { "test": "node --test" } }
JSON_EOF
cat > SPEC.md <<'MD_EOF'
# Invoice spec

`formatMoney(cents)` formats an integer number of cents as US dollars with a comma thousands separator and exactly two decimals. The minus sign for negative amounts goes before the dollar sign.

- `formatMoney(123450)` -> `$1,234.50`
- `formatMoney(0)` -> `$0.00`
- `formatMoney(5)` -> `$0.05`
- `formatMoney(99)` -> `$0.99`
- `formatMoney(100000000)` -> `$1,000,000.00`
- `formatMoney(-500)` -> `-$5.00`

`lineTotal({ priceCents, qty, taxPct = 0 })` returns the line total in cents rounded to the nearest cent:
`Math.round(priceCents * qty * (1 + taxPct / 100))`.

- `{ priceCents: 250, qty: 3 }` -> `750`
- `{ priceCents: 999, qty: 2, taxPct: 8.25 }` -> `2163` (1998 * 1.0825 = 2162.835)
MD_EOF
cat > src/invoice.mjs <<'JS_EOF'
export function formatMoney(cents) {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, '0');
  const withCommas = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}$${withCommas}.${rest}`;
}

export function lineTotal({ priceCents, qty, taxPct = 0 }) {
  return Math.round(priceCents * qty * (1 + taxPct / 100));
}
JS_EOF
cat > test/invoice.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, lineTotal } from '../src/invoice.mjs';

test('formats thousands with a comma', () => {
  assert.equal(formatMoney(123450), '$1234.50');
});

test('formats zero', () => {
  assert.equal(formatMoney(0), '$0.00');
});

test('pads cents', () => {
  assert.equal(formatMoney(5), '$0.5');
});

test('puts the minus sign before the dollar sign', () => {
  assert.equal(formatMoney(-500), '$-5.00');
});

test('computes a line total without tax', () => {
  assert.equal(lineTotal({ priceCents: 250, qty: 3 }), 750);
});

test('computes a line total with tax, rounded to the nearest cent', () => {
  assert.equal(lineTotal({ priceCents: 999, qty: 2, taxPct: 8.25 }), 2162);
});
JS_EOF

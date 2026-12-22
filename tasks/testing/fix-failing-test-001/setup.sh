#!/usr/bin/env bash
set -euo pipefail
mkdir -p src test
cat > package.json <<'JSON_EOF'
{ "name": "cart", "private": true, "type": "module", "scripts": { "test": "node --test" } }
JSON_EOF
cat > SPEC.md <<'MD_EOF'
# Cart spec

`cartTotal(items, discountPct = 0)` returns the order total in dollars, rounded to 2 decimals:

1. Each item has `price` (dollars) and `qty` (units). Subtotal = sum of `price * qty`.
2. Then apply the discount: `discountPct` percent off (0 to 100). Values outside 0..100 are clamped.
3. An empty cart returns 0.
MD_EOF
cat > src/cart.mjs <<'JS_EOF'
/**
 * Total for a shopping cart.
 * TODO: ignores qty and discountPct.
 */
export function cartTotal(items, discountPct = 0) {
  let total = 0;
  for (const item of items) {
    total += item.price;
  }
  return total;
}
JS_EOF
cat > test/cart.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartTotal } from '../src/cart.mjs';

test('an empty cart costs nothing', () => {
  assert.equal(cartTotal([]), 0);
});

test('sums price times quantity', () => {
  assert.equal(cartTotal([{ price: 5, qty: 3 }, { price: 2, qty: 1 }]), 17);
});

test('applies a percentage discount', () => {
  assert.equal(cartTotal([{ price: 10, qty: 2 }], 10), 18);
});

test('rounds to cents', () => {
  assert.equal(cartTotal([{ price: 0.1, qty: 3 }], 10), 0.27);
});

test('a 100 percent discount is free', () => {
  assert.equal(cartTotal([{ price: 4, qty: 2 }], 100), 0);
});
JS_EOF

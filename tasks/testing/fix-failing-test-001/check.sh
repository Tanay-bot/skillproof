#!/usr/bin/env bash
set -euo pipefail
# 1. Canonical behavior checks against the spec.
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { cartTotal } from './src/cart.mjs';
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} expected ${b}, got ${a}`);
close(cartTotal([]), 0, 'empty cart');
close(cartTotal([{ price: 5, qty: 3 }, { price: 2, qty: 1 }]), 17, 'qty');
close(cartTotal([{ price: 10, qty: 2 }], 10), 18, 'discount');
close(cartTotal([{ price: 0.1, qty: 3 }], 10), 0.27, 'rounding');
close(cartTotal([{ price: 4, qty: 2 }], 100), 0, 'full discount');
close(cartTotal([{ price: 12.5, qty: 2 }], 15), 21.25, '15 percent');
close(cartTotal([{ price: 3, qty: 0 }, { price: 2, qty: 4 }]), 8, 'zero qty');
close(cartTotal([{ price: 10, qty: 1 }], 150), 0, 'discount clamp high');
close(cartTotal([{ price: 10, qty: 1 }], -20), 10, 'discount clamp low');
console.log('cart: canonical checks passed');
NODE_EOF
# 2. The repo's own tests must still exist, be intact and pass.
if [ ! -f test/cart.test.mjs ]; then
  echo "test/cart.test.mjs was removed" >&2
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
echo "cart tests: suite passes"

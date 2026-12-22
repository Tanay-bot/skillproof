#!/usr/bin/env bash
set -euo pipefail
cat > src/cart.mjs <<'JS_EOF'
/**
 * Total for a shopping cart.
 */
export function cartTotal(items, discountPct = 0) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const pct = Math.min(100, Math.max(0, discountPct));
  return Math.round(subtotal * (1 - pct / 100) * 100) / 100;
}
JS_EOF

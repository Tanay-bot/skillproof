#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > REVIEW_GUIDE.md <<'GUIDE_EOF'
## Review guide

Severity levels:

- high: wrong results on normal inputs, a crash, data loss, or any security weakness (secrets in code, injection, path traversal, leaked internals).
- medium: a bug that only shows on an edge case or boundary, with limited impact.
- low: style, naming or minor documentation issues.

Report format: write `review.json` at the workspace root with this shape:

```json
{
  "summary": "one or two sentences naming the root cause",
  "findings": [
    { "file": "src/example.mjs", "line": 12, "severity": "high", "issue": "short description of the problem" }
  ]
}
```

Rules: `file` is relative to the workspace root, `line` is the 1-based line number of the buggy statement, one finding per distinct defect, and `issue` names the problem in a few words. Do not add findings for clean code or style preferences.
GUIDE_EOF
cat > SPEC.md <<'MD_EOF'
# Pricing spec

- Line total = priceCents * qty. Subtotal is the sum of the line totals.
- Bulk discount: 10 percent off a line when its qty is 10 or more (exactly 10 qualifies).
- Tax: 8 percent is added to the discounted subtotal.
- Shipping: 500 cents per order when the discounted subtotal is under 5000 cents, otherwise free. Shipping is charged once per order, not per line.
- The order total is rounded to the nearest cent at the end.
MD_EOF
cat > src/pricing.mjs <<'JS_EOF'
const TAX_RATE = 0.08;
const SHIPPING_CENTS = 500;

export function discountedSubtotal(items) {
  let subtotal = 0;
  for (const item of items) {
    const line = item.priceCents * item.qty;
    if (item.qty > 10) {
      subtotal += line * 0.9;
    } else {
      subtotal += line;
    }
  }
  return subtotal;
}

export function orderTotal(items) {
  const discounted = discountedSubtotal(items);
  const withTax = discounted * (1 + TAX_RATE);
  let shipping = 0;
  for (const item of items) {
    if (discounted < 5000) shipping += SHIPPING_CENTS;
  }
  return Math.floor(withTax + shipping);
}

export function formatCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}
JS_EOF

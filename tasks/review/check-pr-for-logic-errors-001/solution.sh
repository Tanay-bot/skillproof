#!/usr/bin/env bash
set -euo pipefail
cat > review.json <<'JSON_EOF'
{
  "summary": "src/pricing.mjs has three defects against SPEC.md: the bulk discount uses > 10 instead of >= 10, shipping is added once per line instead of once per order, and the final total is floored instead of rounded.",
  "findings": [
    { "file": "src/pricing.mjs", "line": 8, "severity": "medium", "issue": "Boundary off-by-one: the bulk discount uses item.qty > 10, but the spec says qty 10 or more qualifies." },
    { "file": "src/pricing.mjs", "line": 22, "severity": "medium", "issue": "Shipping is added inside the per-item loop, so it is charged once per line instead of once per order." },
    { "file": "src/pricing.mjs", "line": 24, "severity": "medium", "issue": "Math.floor truncates the total instead of rounding to the nearest cent." }
  ]
}
JSON_EOF

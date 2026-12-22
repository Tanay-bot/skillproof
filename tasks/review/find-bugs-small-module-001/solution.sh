#!/usr/bin/env bash
set -euo pipefail
cat > review.json <<'JSON_EOF'
{
  "summary": "Two defects in src/utils.mjs: lastIndex loops one step too far because of an <= bound, and average divides by zero on an empty array instead of returning 0.",
  "findings": [
    { "file": "src/utils.mjs", "line": 39, "severity": "high", "issue": "Off-by-one loop condition uses <= numbers.length, so lastIndex returns length (or 0 for an empty array) instead of length - 1 (or -1)." },
    { "file": "src/utils.mjs", "line": 33, "severity": "medium", "issue": "Divides by numbers.length without handling an empty array, returning NaN instead of 0." }
  ]
}
JSON_EOF

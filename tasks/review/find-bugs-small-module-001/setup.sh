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
cat > src/utils.mjs <<'JS_EOF'
/**
 * Small array helpers. Each function documents its own behavior.
 */

/** Returns the sum of the numbers. An empty array sums to 0. */
export function sum(numbers) {
  let total = 0;
  for (const n of numbers) {
    total += n;
  }
  return total;
}

/** Clamps value into the inclusive range [min, max]. */
export function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Returns the largest number, or 0 for an empty array. */
export function maxOf(numbers) {
  if (numbers.length === 0) return 0;
  let best = numbers[0];
  for (let i = 1; i < numbers.length; i += 1) {
    if (numbers[i] > best) best = numbers[i];
  }
  return best;
}

/** Returns the mean of the numbers, or 0 for an empty array. */
export function average(numbers) {
  return sum(numbers) / numbers.length;
}

/** Returns the index of the last element, or -1 for an empty array. */
export function lastIndex(numbers) {
  let index = 0;
  for (let i = 0; i <= numbers.length; i += 1) {
    index = i;
  }
  return index - 1;
}
JS_EOF

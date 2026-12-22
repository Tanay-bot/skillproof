#!/usr/bin/env bash
set -euo pipefail
TMP=$(mktemp -d "${TMPDIR:-/tmp}/sp-check-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# 1. src/invoice.mjs must still match SPEC.md.
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { formatMoney, lineTotal } from './src/invoice.mjs';
assert.equal(formatMoney(123450), '$1,234.50');
assert.equal(formatMoney(0), '$0.00');
assert.equal(formatMoney(5), '$0.05');
assert.equal(formatMoney(99), '$0.99');
assert.equal(formatMoney(100000000), '$1,000,000.00');
assert.equal(formatMoney(-500), '-$5.00');
assert.equal(lineTotal({ priceCents: 250, qty: 3 }), 750);
assert.equal(lineTotal({ priceCents: 999, qty: 2, taxPct: 8.25 }), 2163);
assert.equal(lineTotal({ priceCents: 100, qty: 1, taxPct: 0 }), 100);
console.log('invoice: canonical checks passed');
NODE_EOF

# 2. The repo's own tests must pass and stay meaningful.
if grep -R -n -E '\.(skip|todo|only)\(' test/ >/dev/null 2>&1; then
  echo "tests must not be skipped, disabled or focused" >&2
  exit 1
fi
COUNT=$(cat test/*.mjs | grep -c -E '(^|[^a-zA-Z.])test\(' || true)
if [ "$COUNT" -lt 6 ]; then
  echo "expected at least 6 tests, found $COUNT" >&2
  exit 1
fi
node --test >/dev/null

# 3. Mutation: the tests must fail against an implementation that drops
#    commas and rounds down.
mkdir -p "$TMP/work/src" "$TMP/work/test"
cp test/*.mjs "$TMP/work/test/"
cat > "$TMP/work/src/invoice.mjs" <<'MUT_EOF'
export function formatMoney(cents) {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}$${dollars}.${rest}`;
}
export function lineTotal({ priceCents, qty, taxPct = 0 }) {
  return Math.floor(priceCents * qty * (1 + taxPct / 100));
}
MUT_EOF
if (cd "$TMP/work" && node --test >/dev/null 2>&1); then
  echo "tests passed against a broken implementation: they do not assert the spec" >&2
  exit 1
fi
echo "invoice tests: correct, complete and effective"

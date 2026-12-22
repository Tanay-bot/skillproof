#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/csv.mjs <<'JS_EOF'
/**
 * Parse CSV text into rows of string fields.
 * TODO: this naive split breaks on quoted fields.
 */
export function parseCsv(text) {
  if (!text) return [];
  return text.trim().split(/\r?\n/).map((line) => line.split(','));
}
JS_EOF

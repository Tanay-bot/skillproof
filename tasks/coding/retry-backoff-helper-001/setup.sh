#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/retry.mjs <<'JS_EOF'
/**
 * Retry an async function with exponential backoff.
 * TODO: ignores retries, delay, shouldRetry and onRetry.
 */
export async function retry(fn, options = {}) {
  return fn(1);
}
JS_EOF

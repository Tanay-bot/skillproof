#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/retry.mjs <<'JS_EOF'
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Retry an async function with exponential backoff.
 */
export async function retry(fn, options = {}) {
  const {
    retries = 3,
    baseDelayMs = 100,
    factor = 2,
    maxDelayMs = 2000,
    shouldRetry = () => true,
    onRetry,
    sleep = defaultSleep,
  } = options;
  const maxRetries = Math.max(0, Math.floor(retries));
  let lastError;
  for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (attempt > maxRetries) break;
      if (!shouldRetry(error, attempt)) throw error;
      const delayMs = Math.min(maxDelayMs, baseDelayMs * factor ** (attempt - 1));
      if (onRetry) onRetry(error, attempt, delayMs);
      await sleep(delayMs);
    }
  }
  throw lastError;
}
JS_EOF

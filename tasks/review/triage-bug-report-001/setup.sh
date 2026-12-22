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
cat > BUG_REPORT.md <<'MD_EOF'
# Bug report: cache misses and stale entries after the v2.3 release

Two problems show up in production since v2.3:

1. After a cache reaches its size limit, the entry that was just stored disappears. A put followed by a get returns nothing, and the oldest entry is still there.
2. Entries are still returned as fresh at the exact millisecond when their TTL ends. They only expire one millisecond later.

The logs show a lot of "cache size" warnings from the logger right before failures, but the logger only formats a string and does not touch cache state.
MD_EOF
cat > src/cache.mjs <<'JS_EOF'
/**
 * Tiny TTL cache with a fixed maximum number of entries.
 * Defaults: maxSize 2, ttlMs 1000.
 */
export class Cache {
  constructor({ maxSize = 2, ttlMs = 1000, now = () => Date.now() } = {}) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
    this.now = now;
    this.map = new Map();
  }

  set(key, value) {
    const expiresAt = this.now() + this.ttlMs;
    this.map.set(key, { value, expiresAt });
    while (this.map.size > this.maxSize) {
      const oldest = this.map.keys().next().value;
      this.map.delete(key);
    }
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (this.now() > entry.expiresAt) {
      this.map.delete(key);
      return undefined;
    }
    return entry.value;
  }

  get size() {
    return this.map.size;
  }
}
JS_EOF
cat > src/logger.mjs <<'JS_EOF'
/**
 * Formats a log line for cache size changes. Pure function: it never changes cache state.
 */
export function logCacheSize(size, maxSize) {
  const level = size >= maxSize ? 'warn' : 'info';
  return `[${level}] cache size ${size}/${maxSize}`;
}

export function formatBanner(version) {
  return `online-cache ${version}`;
}
JS_EOF

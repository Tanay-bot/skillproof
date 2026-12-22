#!/usr/bin/env bash
set -euo pipefail
cat > review.json <<'JSON_EOF'
{
  "summary": "The root cause is in src/cache.mjs: set() evicts the newly added key instead of the oldest entry, and get() treats entries as fresh at the exact TTL deadline. The cache size warnings from src/logger.mjs are log noise, not a defect.",
  "findings": [
    { "file": "src/cache.mjs", "line": 18, "severity": "high", "issue": "Eviction deletes the newly inserted key instead of the oldest key, so the entry just stored is lost." },
    { "file": "src/cache.mjs", "line": 25, "severity": "medium", "issue": "TTL boundary off-by-one: uses now() > expiresAt instead of >=, so entries stay fresh at the exact deadline." }
  ]
}
JSON_EOF

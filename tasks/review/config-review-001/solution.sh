#!/usr/bin/env bash
set -euo pipefail
cat > review.json <<'JSON_EOF'
{
  "summary": "config/deploy.yaml violates four rules in src/schema.mjs: replicas below the minimum, an unpinned :latest image, a timeout above the maximum, and a plaintext API key.",
  "findings": [
    { "file": "config/deploy.yaml", "line": 4, "severity": "high", "issue": "replicas is 0, below the minimum of 2, which would leave the service unavailable." },
    { "file": "config/deploy.yaml", "line": 5, "severity": "medium", "issue": "Image uses the mutable :latest tag instead of a pinned version or digest." },
    { "file": "config/deploy.yaml", "line": 6, "severity": "medium", "issue": "timeoutSeconds is 300, above the maximum of 120." },
    { "file": "config/deploy.yaml", "line": 8, "severity": "high", "issue": "Plaintext API secret stored in the config file instead of a secretRef." }
  ]
}
JSON_EOF

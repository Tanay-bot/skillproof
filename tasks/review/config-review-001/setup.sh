#!/usr/bin/env bash
set -euo pipefail
mkdir -p src config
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
cat > src/schema.mjs <<'JS_EOF'
export const LIMITS = {
  replicas: { min: 2, max: 20 },
  timeoutSeconds: { min: 10, max: 120 },
};

export const IMAGE_RULE =
  'Images must be pinned to an explicit version tag or digest. The :latest tag is not allowed.';

export const SECRET_RULE =
  'Secrets must not be stored in config files. Use secretRef with the name of a secret managed outside the repository.';
JS_EOF
cat > config/deploy.yaml <<'YAML_EOF'
# Deployment overlay for production
name: web-production
region: eu-west-1
replicas: 0
image: registry.example.com/web:latest
timeoutSeconds: 300
maxRetries: 3
apiKey: deploy_live_9f8a7b6c5d
YAML_EOF

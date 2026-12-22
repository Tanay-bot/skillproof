#!/usr/bin/env bash
set -euo pipefail
cat > docs/guide.md <<'MD_EOF'
# API errors guide

This guide lists the error codes the API can return and tells you whether the request can be retried.

## Error table

| Code | Meaning | Retryable |
| ---- | ---- | ---- |
| 400 | Bad request | no |
| 404 | Not found | no |
| 429 | Rate limited | yes |
| 503 | Service unavailable | yes |

## Retry policy

Read the [retry guide](retry.md) for backoff details.

## Example payload

```json
{
  "code": 429,
  "meaning": "Rate limited",
  "retryable": true
}
```
MD_EOF

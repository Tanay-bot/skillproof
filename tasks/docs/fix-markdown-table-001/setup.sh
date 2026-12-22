#!/usr/bin/env bash
set -euo pipefail
mkdir -p docs
cat > docs/retry.md <<'MD_EOF'
# Retry guide

Retry requests that fail with a retryable error code, using exponential backoff with jitter.

- First retry: wait about 500 ms.
- Double the wait after each attempt, up to 30 seconds.
- Give up after 5 attempts.
MD_EOF
cat > docs/guide.md <<'MD_EOF'
# API errors guide

This guide lists the error codes the API can return and tells you whether the request can be retried.

## Error table

| Code | Meaning | Retryable |
| ---- | ---- |
| 400 | Bad request | no |
| 404 | Not found | no |
| 429 | Rate limited | yes |
| 503 | Service unavailable |

## Retry policy

Read the [retry guide](../retry.md) for backoff details.

## Example payload

```json
{
  "code": 429,
  "meaning": "Rate limited",
  "retryable": "yes",
}
```
MD_EOF

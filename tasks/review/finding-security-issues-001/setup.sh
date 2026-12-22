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
cat > src/server.mjs <<'JS_EOF'
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const UPLOADS = '/srv/uploads';
const ADMIN_TOKEN = 'adm-live-9f8a7b6c';

export async function getUser(db, req) {
  const id = String(req.query.id ?? '');
  return db.query(`SELECT * FROM users WHERE id = ${id}`);
}

export async function readUpload(req, res) {
  const name = req.params.name;
  if (typeof name !== 'string' || name.length === 0 || name.length > 100) {
    return res.status(400).end();
  }
  const file = path.join(UPLOADS, name);
  const data = await readFile(file, 'utf8');
  return res.send(data);
}

export function errorHandler(err, req, res, next) {
  return res.status(500).send(err.stack);
}

export function health(req, res) {
  return res.json({ ok: true });
}
JS_EOF

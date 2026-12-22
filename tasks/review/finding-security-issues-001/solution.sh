#!/usr/bin/env bash
set -euo pipefail
cat > review.json <<'JSON_EOF'
{
  "summary": "src/server.mjs has four high-severity security weaknesses: a hardcoded admin token, SQL injection in getUser, path traversal in readUpload, and stack trace disclosure in errorHandler.",
  "findings": [
    { "file": "src/server.mjs", "line": 5, "severity": "high", "issue": "Hardcoded admin secret token committed in source code." },
    { "file": "src/server.mjs", "line": 9, "severity": "high", "issue": "SQL injection: user input is concatenated directly into the SQL query string." },
    { "file": "src/server.mjs", "line": 17, "severity": "high", "issue": "Path traversal: path.join(UPLOADS, name) allows ../ sequences to read files outside the uploads directory." },
    { "file": "src/server.mjs", "line": 23, "severity": "high", "issue": "Stack trace leak: err.stack is sent to the client, exposing internal paths and implementation details." }
  ]
}
JSON_EOF

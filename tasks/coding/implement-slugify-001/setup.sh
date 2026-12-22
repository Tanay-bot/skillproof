#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/slugify.mjs <<'JS_EOF'
/**
 * Turn a title into a URL slug.
 * TODO: this only lowercases the input.
 */
export function slugify(input) {
  return String(input).toLowerCase();
}
JS_EOF

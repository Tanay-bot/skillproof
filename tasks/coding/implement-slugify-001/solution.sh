#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/slugify.mjs <<'JS_EOF'
/**
 * Turn a title into a URL slug.
 */
export function slugify(input) {
  const slug = String(input ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return slug || 'item';
}
JS_EOF

#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/paginate.mjs <<'JS_EOF'
/**
 * Paginate an array. Returns the slice for the requested 1-based page.
 * TODO: off-by-one bugs, no page clamping.
 */
export function paginate(items, page, perPage) {
  const total = items.length;
  const totalPages = Math.floor(total / perPage);
  const start = (page - 1) * perPage;
  const end = Math.min(start + perPage - 1, total);
  return {
    items: items.slice(start, end),
    page,
    perPage,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}
JS_EOF

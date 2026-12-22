#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/paginate.mjs <<'JS_EOF'
/**
 * Paginate an array. Returns the slice for the requested 1-based page.
 * Out-of-range pages are clamped to [1, totalPages].
 */
export function paginate(items, page, perPage) {
  const per = Math.max(1, Math.trunc(perPage));
  const total = items.length;
  const totalPages = Math.ceil(total / per);
  const current = totalPages === 0 ? 1 : Math.min(Math.max(1, Math.trunc(page)), totalPages);
  const start = (current - 1) * per;
  return {
    items: items.slice(start, start + per),
    page: current,
    perPage: per,
    total,
    totalPages,
    hasNext: current < totalPages,
    hasPrev: current > 1,
  };
}
JS_EOF

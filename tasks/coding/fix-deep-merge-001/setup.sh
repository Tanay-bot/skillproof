#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/deepMerge.mjs <<'JS_EOF'
/**
 * Deep merge sources into target.
 * TODO: mutates target, concatenates arrays, drops nulls and shares references.
 */
export function deepMerge(target, ...sources) {
  const out = target;
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const [key, value] of Object.entries(source)) {
      if (Array.isArray(value) && Array.isArray(out[key])) {
        out[key] = out[key].concat(value);
        continue;
      }
      if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
        const base = out[key] && typeof out[key] === 'object' ? out[key] : {};
        out[key] = deepMerge(base, value);
        continue;
      }
      if (value === null || value === undefined) continue;
      out[key] = value;
    }
  }
  return out;
}
JS_EOF

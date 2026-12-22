#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/deepMerge.mjs <<'JS_EOF'
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneValue(value) {
  return isPlainObject(value) ? mergeInto({}, value) : value;
}

function mergeInto(base, source) {
  const out = {};
  if (isPlainObject(base)) {
    for (const key of Object.keys(base)) {
      if (UNSAFE_KEYS.has(key)) continue;
      out[key] = cloneValue(base[key]);
    }
  }
  if (isPlainObject(source)) {
    for (const key of Object.keys(source)) {
      if (UNSAFE_KEYS.has(key)) continue;
      const value = source[key];
      if (value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(out[key])) {
        out[key] = mergeInto(out[key], value);
      } else {
        out[key] = cloneValue(value);
      }
    }
  }
  return out;
}

/**
 * Pure deep merge: returns a new object and never mutates its arguments.
 */
export function deepMerge(target, ...sources) {
  let out = isPlainObject(target) ? mergeInto({}, target) : {};
  for (const source of sources) {
    if (source === null || source === undefined) continue;
    if (!isPlainObject(source)) continue;
    out = mergeInto(out, source);
  }
  return out;
}
JS_EOF

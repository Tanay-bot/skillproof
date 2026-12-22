#!/usr/bin/env bash
set -euo pipefail
mkdir -p src test
cat > package.json <<'JSON_EOF'
{ "name": "validate", "private": true, "type": "module", "scripts": { "test": "node --test" } }
JSON_EOF
cat > SPEC.md <<'MD_EOF'
# validateConfig spec

`validateConfig(obj)` returns `{ ok: true, errors: [] }` for a valid config, otherwise `{ ok: false, errors: [{ field, message }] }` with one entry per problem. `field` is the offending key.

1. `obj` must be a plain object. Otherwise return one error with field `config`.
2. Only `name`, `port` and `tags` are allowed. Any other key is an error with that key as `field`.
3. `name`: required string, non-empty after trimming, at most 40 characters after trimming. Errors use field `name`.
4. `port`: required number, an integer from 1 to 65535 inclusive. Errors use field `port`.
5. `tags`: required array of 1 to 5 non-empty strings. No duplicates. Errors use field `tags`.

A valid example: `{ name: "api", port: 8080, tags: ["prod", "eu"] }`.
MD_EOF
cat > src/validate.mjs <<'JS_EOF'
const ALLOWED = new Set(['name', 'port', 'tags']);

export function validateConfig(obj) {
  const errors = [];
  const add = (field, message) => errors.push({ field, message });

  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, errors: [{ field: 'config', message: 'Config must be an object.' }] };
  }

  for (const key of Object.keys(obj)) {
    if (!ALLOWED.has(key)) add(key, `Unknown field "${key}".`);
  }

  const { name, port, tags } = obj;

  if (typeof name !== 'string' || name.trim().length === 0) add('name', 'name is required and must be a non-empty string.');
  else if (name.trim().length > 40) add('name', 'name must be at most 40 characters.');

  if (typeof port !== 'number' || !Number.isFinite(port)) add('port', 'port is required and must be a number.');
  else if (!Number.isInteger(port)) add('port', 'port must be an integer.');
  else if (port < 1 || port > 65535) add('port', 'port must be between 1 and 65535.');

  if (!Array.isArray(tags)) add('tags', 'tags is required and must be an array.');
  else {
    if (tags.length < 1) add('tags', 'tags must contain at least one tag.');
    if (tags.length > 5) add('tags', 'tags must contain at most 5 tags.');
    if (tags.some((t) => typeof t !== 'string' || t.trim().length === 0)) add('tags', 'every tag must be a non-empty string.');
    if (new Set(tags).size !== tags.length) add('tags', 'tags must not contain duplicates.');
  }

  return { ok: errors.length === 0, errors };
}
JS_EOF
cat > test/validate.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from '../src/validate.mjs';

test('accepts a valid config', () => {
  assert.deepEqual(validateConfig({ name: 'api', port: 8080, tags: ['prod'] }), { ok: true, errors: [] });
});

test('rejects a missing name', () => {
  const res = validateConfig({ port: 8080, tags: ['prod'] });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.field === 'name'));
});

test('rejects a missing port', () => {
  const res = validateConfig({ name: 'api', tags: ['prod'] });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.field === 'port'));
});

test('rejects tags that are not an array', () => {
  const res = validateConfig({ name: 'api', port: 8080, tags: 'prod' });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.field === 'tags'));
});

test('rejects a non-object config', () => {
  const res = validateConfig(null);
  assert.equal(res.ok, false);
  assert.equal(res.errors[0].field, 'config');
});
JS_EOF

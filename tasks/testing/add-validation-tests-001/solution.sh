#!/usr/bin/env bash
set -euo pipefail
cat > test/validate.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from '../src/validate.mjs';

const valid = () => ({ name: 'api', port: 8080, tags: ['prod', 'eu'] });
const fields = (res) => res.errors.map((e) => e.field);

test('accepts a valid config', () => {
  assert.deepEqual(validateConfig(valid()), { ok: true, errors: [] });
});

test('rejects a missing name', () => {
  const res = validateConfig({ port: 8080, tags: ['prod'] });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('name'));
});

test('rejects a blank or non-string name', () => {
  for (const name of ['', '   ', 42]) {
    const res = validateConfig({ ...valid(), name });
    assert.equal(res.ok, false);
    assert.ok(fields(res).includes('name'));
  }
});

test('rejects a name longer than 40 characters', () => {
  const res = validateConfig({ ...valid(), name: 'a'.repeat(41) });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('name'));
});

test('accepts a 40 character name', () => {
  assert.equal(validateConfig({ ...valid(), name: 'a'.repeat(40) }).ok, true);
});

test('rejects unknown fields', () => {
  const res = validateConfig({ ...valid(), region: 'eu' });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('region'));
});

test('rejects a missing or non-number port', () => {
  for (const port of [undefined, '8080', NaN]) {
    const res = validateConfig({ ...valid(), port });
    assert.equal(res.ok, false);
    assert.ok(fields(res).includes('port'));
  }
});

test('rejects a non-integer port', () => {
  const res = validateConfig({ ...valid(), port: 80.5 });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('port'));
});

test('rejects a port below 1', () => {
  const res = validateConfig({ ...valid(), port: 0 });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('port'));
});

test('rejects a port above 65535', () => {
  const res = validateConfig({ ...valid(), port: 65536 });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('port'));
});

test('accepts the port boundaries 1 and 65535', () => {
  assert.equal(validateConfig({ ...valid(), port: 1 }).ok, true);
  assert.equal(validateConfig({ ...valid(), port: 65535 }).ok, true);
});

test('rejects tags that are not an array', () => {
  const res = validateConfig({ ...valid(), tags: 'prod' });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('tags'));
});

test('rejects an empty tag list', () => {
  const res = validateConfig({ ...valid(), tags: [] });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('tags'));
});

test('rejects more than 5 tags', () => {
  const res = validateConfig({ ...valid(), tags: ['a', 'b', 'c', 'd', 'e', 'f'] });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('tags'));
});

test('accepts exactly 5 tags', () => {
  assert.equal(validateConfig({ ...valid(), tags: ['a', 'b', 'c', 'd', 'e'] }).ok, true);
});

test('rejects duplicate tags', () => {
  const res = validateConfig({ ...valid(), tags: ['prod', 'eu', 'prod'] });
  assert.equal(res.ok, false);
  assert.ok(fields(res).includes('tags'));
});

test('rejects non-string or empty tags', () => {
  for (const tags of [[42], ['prod', ''], ['prod', '   ']]) {
    const res = validateConfig({ ...valid(), tags });
    assert.equal(res.ok, false);
    assert.ok(fields(res).includes('tags'));
  }
});

test('rejects a non-object config', () => {
  for (const bad of [null, [], 'x']) {
    const res = validateConfig(bad);
    assert.equal(res.ok, false);
    assert.equal(res.errors[0].field, 'config');
  }
});
JS_EOF

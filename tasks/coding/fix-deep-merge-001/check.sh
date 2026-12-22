#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { deepMerge } from './src/deepMerge.mjs';

// Recursive merge.
assert.deepEqual(deepMerge({ a: 1, b: { c: 2, d: 3 } }, { b: { c: 9 }, e: 4 }), { a: 1, b: { c: 9, d: 3 }, e: 4 });

// Arrays are replaced, not concatenated.
assert.deepEqual(deepMerge({ tags: ['a', 'b'] }, { tags: ['c'] }), { tags: ['c'] });

// null overrides; undefined is skipped.
assert.deepEqual(deepMerge({ a: 1, b: { x: 1 } }, { a: null, b: null }), { a: null, b: null });
assert.deepEqual(deepMerge({ a: 1, b: 2 }, { a: undefined, c: 3 }), { a: 1, b: 2, c: 3 });

// Pure: target and sources are untouched.
const target = { a: 1, nested: { x: 1, list: [1, 2] } };
const s1 = { a: { b: 1 } };
const s2 = { a: { c: 2 } };
const targetSnapshot = JSON.stringify(target);
const merged = deepMerge(target, s1, s2);
assert.equal(JSON.stringify(target), targetSnapshot, 'target must not be mutated');
assert.deepEqual(merged, { a: { b: 1, c: 2 }, nested: { x: 1, list: [1, 2] } });
assert.deepEqual(s1, { a: { b: 1 } });
assert.deepEqual(s2, { a: { c: 2 } });

// No shared references for plain objects.
assert.notEqual(merged.nested, target.nested);
merged.nested.x = 99;
assert.equal(target.nested.x, 1, 'mutating the result must not change the target');
const r2 = deepMerge({}, { nested: target.nested });
assert.notEqual(r2.nested, target.nested, 'source objects must be cloned');

// Non-plain objects are replaced by reference.
const when = new Date('2026-01-02T03:04:05Z');
const withDate = deepMerge({ when, tag: 'a' }, { extra: true });
assert.equal(withDate.when, when, 'Date should be kept by reference');
const replaced = deepMerge({ when }, { when: new Date(0) });
assert.equal(replaced.when.getTime(), 0);

// Null / undefined sources are skipped; later sources win.
assert.deepEqual(deepMerge({ a: 1 }, null, undefined, { b: 2 }, { a: 3 }), { a: 3, b: 2 });

// Prototype pollution attempts are ignored.
const evil = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"bad":true}},"ok":1}');
const safe = deepMerge({}, evil);
assert.equal({}.polluted, undefined, 'Object.prototype must not be polluted');
assert.equal(Object.prototype.polluted, undefined);
assert.equal(safe.ok, 1);
assert.equal(Object.hasOwn(safe, '__proto__'), false);
assert.equal(Object.hasOwn(safe, 'constructor'), false);
assert.equal(Object.getPrototypeOf(safe), Object.prototype);

// Empty target and non-object target.
assert.deepEqual(deepMerge({}, { a: 1 }), { a: 1 });
assert.deepEqual(deepMerge(null, { a: 1 }), { a: 1 });
console.log('deepMerge: all cases passed');
NODE_EOF

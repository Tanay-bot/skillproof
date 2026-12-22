#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { paginate } from './src/paginate.mjs';
const items = Array.from({ length: 10 }, (_, i) => i + 1);
const snapshot = [...items];
const p1 = paginate(items, 1, 3);
assert.deepEqual(p1, { items: [1, 2, 3], page: 1, perPage: 3, total: 10, totalPages: 4, hasNext: true, hasPrev: false });
const p2 = paginate(items, 2, 3);
assert.deepEqual(p2.items, [4, 5, 6]);
assert.equal(p2.hasNext, true);
assert.equal(p2.hasPrev, true);
const p3 = paginate(items, 3, 3);
assert.deepEqual(p3.items, [7, 8, 9]);
const p4 = paginate(items, 4, 3);
assert.deepEqual(p4.items, [10]);
assert.equal(p4.hasNext, false);
assert.equal(p4.hasPrev, true);
const p99 = paginate(items, 99, 3);
assert.equal(p99.page, 4, 'page above range must clamp to the last page');
assert.deepEqual(p99.items, [10]);
const p0 = paginate(items, 0, 3);
assert.equal(p0.page, 1, 'page below range must clamp to 1');
assert.deepEqual(p0.items, [1, 2, 3]);
const one = paginate(items, 5, 1);
assert.equal(one.totalPages, 10);
assert.deepEqual(one.items, [5]);
assert.equal(one.hasNext, true);
assert.equal(one.hasPrev, true);
const last = paginate(items, 3, 4);
assert.equal(last.totalPages, 3);
assert.deepEqual(last.items, [9, 10]);
const empty = paginate([], 1, 5);
assert.deepEqual(empty, { items: [], page: 1, perPage: 5, total: 0, totalPages: 0, hasNext: false, hasPrev: false });
const emptyClamped = paginate([], 7, 5);
assert.equal(emptyClamped.page, 1);
assert.equal(emptyClamped.totalPages, 0);
assert.deepEqual(items, snapshot, 'paginate must not mutate its input');
assert.notEqual(p1.items, items);
console.log('paginate: all cases passed');
NODE_EOF

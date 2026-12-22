#!/usr/bin/env bash
set -euo pipefail
mkdir -p src test
cat > package.json <<'JSON_EOF'
{ "name": "store", "private": true, "type": "module", "scripts": { "test": "node --test" } }
JSON_EOF
cat > SPEC.md <<'MD_EOF'
# Store spec

`createStore(initial = [])` returns an independent store with:
- `add(id)` adds an id (duplicates are ignored) and returns the store
- `has(id)` returns a boolean
- `remove(id)` removes an id and returns true when it was present
- `clear()` removes everything
- `list()` returns a new array of ids in insertion order
- `size` is the number of ids

`defaultStore` is a shared module-level store. `resetDefaultStore()` clears it. Tests that use `defaultStore` must reset it; tests that do not need shared state should use `createStore()`.
MD_EOF
cat > src/store.mjs <<'JS_EOF'
export function createStore(initial = []) {
  const items = new Set(initial);
  return {
    add(id) {
      items.add(id);
      return this;
    },
    has(id) {
      return items.has(id);
    },
    remove(id) {
      return items.delete(id);
    },
    clear() {
      items.clear();
    },
    list() {
      return [...items];
    },
    get size() {
      return items.size;
    },
  };
}

export const defaultStore = createStore();

export function resetDefaultStore() {
  defaultStore.clear();
}
JS_EOF
cat > test/store.test.mjs <<'JS_EOF'
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, defaultStore, resetDefaultStore } from '../src/store.mjs';

test('a new store is empty', () => {
  assert.deepEqual(createStore().list(), []);
});

test('add and has', () => {
  defaultStore.add('milk');
  assert.equal(defaultStore.has('milk'), true);
});

test('removing an item leaves the rest', () => {
  defaultStore.add('bread');
  defaultStore.remove('milk');
  assert.equal(defaultStore.has('bread'), true);
  assert.equal(defaultStore.has('milk'), false);
});

test('the default store is empty at the start of every test', () => {
  assert.equal(defaultStore.size, 0);
  assert.deepEqual(defaultStore.list(), []);
});

test('resetDefaultStore clears the shared store', () => {
  defaultStore.add('eggs');
  resetDefaultStore();
  assert.equal(defaultStore.size, 0);
});

test('creating two stores keeps them independent', () => {
  const a = createStore(['x']);
  const b = createStore();
  assert.equal(a.has('x'), true);
  assert.equal(b.has('x'), false);
});
JS_EOF

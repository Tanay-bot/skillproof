#!/usr/bin/env bash
set -euo pipefail
cat > test/store.test.mjs <<'JS_EOF'
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, defaultStore, resetDefaultStore } from '../src/store.mjs';

beforeEach(() => {
  resetDefaultStore();
});

test('a new store is empty', () => {
  assert.deepEqual(createStore().list(), []);
  assert.equal(createStore().size, 0);
});

test('add, has and duplicate adds', () => {
  const store = createStore();
  store.add('milk').add('milk');
  assert.equal(store.has('milk'), true);
  assert.deepEqual(store.list(), ['milk']);
});

test('removing an item leaves the rest', () => {
  const store = createStore(['milk', 'bread']);
  assert.equal(store.remove('milk'), true);
  assert.equal(store.remove('milk'), false);
  assert.equal(store.has('bread'), true);
  assert.deepEqual(store.list(), ['bread']);
});

test('the default store is empty at the start of every test', () => {
  assert.equal(defaultStore.size, 0);
  assert.deepEqual(defaultStore.list(), []);
});

test('the default store keeps state within one test', () => {
  defaultStore.add('eggs');
  assert.equal(defaultStore.size, 1);
  assert.equal(defaultStore.has('eggs'), true);
});

test('resetDefaultStore clears the shared store', () => {
  defaultStore.add('eggs');
  resetDefaultStore();
  assert.equal(defaultStore.size, 0);
});

test('clear empties a store and list returns a copy', () => {
  const store = createStore(['a', 'b']);
  const copy = store.list();
  copy.push('c');
  assert.deepEqual(store.list(), ['a', 'b']);
  store.clear();
  assert.equal(store.size, 0);
});

test('creating two stores keeps them independent', () => {
  const a = createStore(['x']);
  const b = createStore();
  a.add('y');
  assert.equal(a.has('x'), true);
  assert.equal(b.has('x'), false);
  assert.equal(b.has('y'), false);
});
JS_EOF

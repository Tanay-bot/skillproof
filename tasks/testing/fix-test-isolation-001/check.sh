#!/usr/bin/env bash
set -euo pipefail
TMP=$(mktemp -d "${TMPDIR:-/tmp}/sp-check-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# 1. Public API of src/store.mjs must still match SPEC.md.
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { createStore, defaultStore, resetDefaultStore } from './src/store.mjs';
const a = createStore(['x']);
const b = createStore();
assert.equal(a.has('x'), true);
assert.equal(b.has('x'), false);
a.add('y').add('y');
assert.deepEqual(a.list(), ['x', 'y']);
const copy = a.list();
copy.push('z');
assert.deepEqual(a.list(), ['x', 'y']);
assert.equal(a.remove('x'), true);
assert.equal(a.remove('x'), false);
assert.equal(a.size, 1);
a.clear();
assert.equal(a.size, 0);
defaultStore.add('t');
resetDefaultStore();
assert.equal(defaultStore.size, 0);
console.log('store: canonical checks passed');
NODE_EOF

# 2. Repo tests must pass together, be meaningful, and not be disabled.
if grep -R -n -E '\.(skip|todo|only)\(' test/ >/dev/null 2>&1; then
  echo "tests must not be skipped, disabled or focused" >&2
  exit 1
fi
COUNT=$(cat test/*.mjs | grep -c -E '(^|[^a-zA-Z.])test\(' || true)
if [ "$COUNT" -lt 6 ]; then
  echo "expected at least 6 tests, found $COUNT" >&2
  exit 1
fi
node --test >/dev/null

# 3. Isolation: dirty defaultStore before every test file and run again.
mkdir -p "$TMP/work/src" "$TMP/work/test"
cp src/store.mjs "$TMP/work/src/store.mjs"
for f in test/*.mjs; do
  {
    printf "import { defaultStore as __dirtyStore } from '../src/store.mjs';\n__dirtyStore.add('dirty-injected');\n"
    cat "$f"
  } > "$TMP/work/test/$(basename "$f")"
done
if ! (cd "$TMP/work" && node --test >/dev/null 2>&1); then
  echo "tests fail when another module has already modified defaultStore: they are not isolated" >&2
  exit 1
fi

# 4. Mutation: tests must catch a broken remove() and a broken duplicate guard.
mkdir -p "$TMP/mut/src" "$TMP/mut/test"
cp test/*.mjs "$TMP/mut/test/"
cat > "$TMP/mut/src/store.mjs" <<'MUT_EOF'
export function createStore(initial = []) {
  const items = new Set(initial);
  return {
    add(id) { items.add(id); return this; },
    has(id) { return items.has(id); },
    remove(id) { return true; },
    clear() { items.clear(); },
    list() { return [...items]; },
    get size() { return items.size; },
  };
}
export const defaultStore = createStore();
export function resetDefaultStore() { defaultStore.clear(); }
MUT_EOF
if (cd "$TMP/mut" && node --test >/dev/null 2>&1); then
  echo "tests passed against a broken remove(): behavior coverage was lost" >&2
  exit 1
fi
echo "store tests: isolated and effective"

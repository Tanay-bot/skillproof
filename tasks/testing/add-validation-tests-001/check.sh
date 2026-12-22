#!/usr/bin/env bash
set -euo pipefail
TMP=$(mktemp -d "${TMPDIR:-/tmp}/sp-check-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# 1. src/validate.mjs must still implement SPEC.md.
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { validateConfig } from './src/validate.mjs';
const ok = { name: 'api', port: 8080, tags: ['prod'] };
assert.deepEqual(validateConfig(ok), { ok: true, errors: [] });
const has = (cfg, field) => { const r = validateConfig(cfg); assert.equal(r.ok, false, JSON.stringify(cfg)); assert.ok(r.errors.some((e) => e.field === field), `expected field ${field}`); };
has({ ...ok, extra: 1 }, 'extra');
has({ ...ok, name: 'a'.repeat(41) }, 'name');
has({ ...ok, name: '   ' }, 'name');
has({ ...ok, port: 0 }, 'port');
has({ ...ok, port: 70000 }, 'port');
has({ ...ok, port: 80.5 }, 'port');
has({ ...ok, tags: [] }, 'tags');
has({ ...ok, tags: ['a', 'b', 'c', 'd', 'e', 'f'] }, 'tags');
has({ ...ok, tags: ['a', 'a'] }, 'tags');
has({ ...ok, tags: ['a', 7] }, 'tags');
assert.equal(validateConfig({ ...ok, name: 'a'.repeat(40), port: 65535, tags: ['a', 'b', 'c', 'd', 'e'] }).ok, true);
assert.equal(validateConfig(null).errors[0].field, 'config');
console.log('validateConfig: canonical checks passed');
NODE_EOF

# 2. Repo suite must pass with at least 12 passing tests and none skipped.
if grep -R -n -E '\.(skip|todo|only)\(' test/ >/dev/null 2>&1; then
  echo "tests must not be skipped, disabled or focused" >&2
  exit 1
fi
OUT=$(node --test --test-reporter=tap 2>&1) || { echo "$OUT" >&2; exit 1; }
PASS=$(printf '%s\n' "$OUT" | sed -n 's/^# pass \([0-9][0-9]*\)$/\1/p' | tail -1)
FAIL=$(printf '%s\n' "$OUT" | sed -n 's/^# fail \([0-9][0-9]*\)$/\1/p' | tail -1)
if [ -z "$PASS" ] || [ "$PASS" -lt 12 ] || [ "${FAIL:-1}" -ne 0 ]; then
  echo "expected at least 12 passing tests and 0 failures, got pass=${PASS:-?} fail=${FAIL:-?}" >&2
  exit 1
fi

# 3. Mutation testing: every rule must be pinned by at least one test.
run_mutant() {
  local name="$1" find="$2" replace="$3"
  local dir="$TMP/$name"
  mkdir -p "$dir/src" "$dir/test"
  cp test/*.mjs "$dir/test/"
  cp src/validate.mjs "$dir/src/validate.mjs"
  node -e '
    const fs = require("node:fs");
    const file = process.argv[1];
    const find = process.argv[2];
    const replace = process.argv[3];
    const src = fs.readFileSync(file, "utf8");
    const idx = src.indexOf(find);
    if (idx === -1) { console.error("MUTATION-NOT-APPLICABLE"); process.exit(3); }
    fs.writeFileSync(file, src.slice(0, idx) + replace + src.slice(idx + find.length));
  ' "$dir/src/validate.mjs" "$find" "$replace" || { echo "mutant $name could not be applied: keep src/validate.mjs as given" >&2; exit 1; }
  if (cd "$dir" && node --test >/dev/null 2>&1); then
    echo "tests did not catch mutant '$name': add a test that fails when this rule breaks" >&2
    exit 1
  fi
}
run_mutant unknown-field "if (!ALLOWED.has(key))" "if (false)"
run_mutant empty-tags "if (tags.length < 1)" "if (false)"
run_mutant max-tags "if (tags.length > 5)" "if (false)"
run_mutant duplicate-tags "if (new Set(tags).size !== tags.length)" "if (false)"
run_mutant integer-port "else if (!Number.isInteger(port))" "else if (false)"
echo "validation tests: complete and mutation-resistant"

#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { parseCsv } from './src/csv.mjs';
const cases = [
  ['a,b\n1,2', [['a', 'b'], ['1', '2']]],
  ['a,b\n1,2\n', [['a', 'b'], ['1', '2']]],
  ['a,b\r\n1,2\r\n', [['a', 'b'], ['1', '2']]],
  ['', []],
  ['only', [['only']]],
  ['name,note\n"Doe, John","said ""hi"""', [['name', 'note'], ['Doe, John', 'said "hi"']]],
  ['a,b\n"line1\nline2",x', [['a', 'b'], ['line1\nline2', 'x']]],
  ['a,b\n,\n', [['a', 'b'], ['', '']]],
  ['x," padded "', [['x', ' padded ']]],
  ['a,"b""c",d', [['a', 'b"c', 'd']]],
  ['1,2,3', [['1', '2', '3']]],
  ['"",b', [['', 'b']]],
];
for (const [input, expected] of cases) {
  assert.deepEqual(parseCsv(input), expected, `parseCsv(${JSON.stringify(input)})`);
}
console.log('parseCsv: all cases passed');
NODE_EOF

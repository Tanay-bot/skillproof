#!/usr/bin/env bash
set -euo pipefail
TMP=$(mktemp -d "${TMPDIR:-/tmp}/sp-check-XXXXXX")
cleanup() {
  rm -f docs/__sp_example_*.mjs
  rm -rf "$TMP"
}
trap cleanup EXIT

# 1. src/client.mjs must be unchanged and must provide the documented API.
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const src = readFileSync('src/client.mjs', 'utf8');
const norm = src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .map((line) => line.replace(/\s*\/\/.*$/, '').trim())
  .filter(Boolean)
  .join('\n');
const hash = createHash('sha256').update(norm).digest('hex');
assert.equal(hash, '127b482f3b8bb06db3d80eca4377e93263bc5351251cf7b70230fabf8dedc05e', 'src/client.mjs must not change: fix the docs, not the client');

const { createClient, ApiError } = await import('./src/client.mjs');
const calls = [];
const fakeFetch = async (url, init) => {
  calls.push({ url, method: init.method, headers: init.headers, body: init.body });
  if (init.method === 'GET' && url === 'https://api.example.test/users?page=2&limit=10') {
    return new Response(JSON.stringify({ users: [{ id: 1 }], page: 2, limit: 10 }), { status: 200 });
  }
  if (init.method === 'POST' && url === 'https://api.example.test/users') {
    return new Response(JSON.stringify({ id: 7, name: 'Ada' }), { status: 201 });
  }
  return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
};
const client = createClient({ baseUrl: 'https://api.example.test/', headers: { 'X-App': 'docs' }, fetchImpl: fakeFetch });
const res = await client.get('/users', { query: { page: 2, limit: 10, skip: undefined } });
assert.equal(res.status, 200);
assert.deepEqual(res.data, { users: [{ id: 1 }], page: 2, limit: 10 });
assert.equal(calls[0].url, 'https://api.example.test/users?page=2&limit=10');
assert.equal(calls[0].headers['X-App'], 'docs');
const post = await client.post('/users', { name: 'Ada' });
assert.equal(post.status, 201);
assert.equal(post.data.id, 7);
assert.equal(calls[1].headers['Content-Type'], 'application/json');
assert.equal(calls[1].body, JSON.stringify({ name: 'Ada' }));
await assert.rejects(
  () => client.request('DELETE', '/users/7'),
  (err) => err instanceof ApiError && err.status === 404 && err.body.error === 'not found' && /DELETE \/users\/7 failed with status 404/.test(err.message),
);
assert.equal(typeof client.delete, 'undefined', 'client.delete must not exist in the client');
console.log('client: canonical checks passed');
NODE_EOF

# 2. The docs must not keep the wrong statements or invent methods.
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const md = readFileSync('docs/api.md', 'utf8');
assert.ok(!/client\.delete\s*\(\s*['"`]/.test(md), 'docs must not show a delete() call: the client has no such method');
assert.ok(!/client\.delete\s*\(\s*path\s*\)/.test(md), 'docs must not document a client.delete(path) method');
assert.ok(!/has no status|no status or body|without a status/i.test(md), 'docs still claim errors have no status');
for (const needle of [/ApiError/, /createClient/, /\.get\s*\(/, /\.post\s*\(/, /\.request\s*\(/, /query/, /\bstatus\b/, /\bdata\b/, /\bbody\b/]) {
  assert.match(md, needle, `docs/api.md must document ${needle}`);
}
console.log('api.md: required topics present, wrong claims removed');
NODE_EOF

# 3. Every js/mjs example must run against the real client with a stub fetch.
cat > "$TMP/stub.mjs" <<'STUB_EOF'
globalThis.fetch = async (url, init = {}) => {
  const method = String(init.method || 'GET').toUpperCase();
  const u = new URL(String(url));
  const json = (status, body) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  if (method === 'GET' && u.pathname === '/users') {
    return json(200, {
      users: [{ id: 1, name: 'Ada' }, { id: 2, name: 'Grace' }],
      page: Number(u.searchParams.get('page') || 1),
      limit: Number(u.searchParams.get('limit') || 10),
    });
  }
  if (method === 'POST' && u.pathname === '/users') {
    const body = init.body ? JSON.parse(init.body) : {};
    return json(201, { id: 7, name: body.name || 'unknown' });
  }
  return json(404, { error: 'not found' });
};
STUB_EOF
STUB_URL="file://$TMP/stub.mjs" node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const md = readFileSync('docs/api.md', 'utf8');
const fenceLines = md.split(/\r?\n/).filter((l) => /^```/.test(l.trim())).length;
assert.ok(fenceLines % 2 === 0, 'docs/api.md has an unclosed code fence');
const blocks = [...md.matchAll(/^```(js|javascript|mjs)\s*\r?\n([\s\S]*?)^```\s*$/gm)].map((m) => m[2].trim()).filter(Boolean);
assert.ok(blocks.length >= 3, `expected at least 3 js examples, found ${blocks.length}`);
const combined = blocks.join('\n');
assert.match(combined, /\.get\s*\([^)]*query/s, 'an example must show get() with a query object');
assert.match(combined, /\.post\s*\(/, 'an example must show post()');
assert.match(combined, /\.request\s*\(/, 'an example must show request()');
assert.match(combined, /ApiError/, 'an example must show ApiError handling');
let i = 0;
for (const block of blocks) {
  i += 1;
  const file = resolve(`docs/__sp_example_${i}.mjs`);
  writeFileSync(file, block + '\n');
  try {
    const res = spawnSync(process.execPath, ['--import', process.env.STUB_URL, file], { cwd: process.cwd(), encoding: 'utf8', timeout: 15000 });
    assert.equal(res.status, 0, `example ${i} failed (exit ${res.status}):\n${block}\n--- stdout ---\n${res.stdout}\n--- stderr ---\n${res.stderr}`);
  } finally {
    rmSync(file, { force: true });
  }
}
console.log(`api.md: ${blocks.length} examples ran against the client`);
NODE_EOF
echo "API docs: accurate and executable"

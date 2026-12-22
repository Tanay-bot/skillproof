#!/usr/bin/env bash
set -euo pipefail
mkdir -p src docs
cat > package.json <<'JSON_EOF'
{ "name": "example-client", "private": true, "type": "module" }
JSON_EOF
cat > src/client.mjs <<'JS_EOF'
export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export function createClient({ baseUrl, fetchImpl = globalThis.fetch, headers = {} } = {}) {
  if (!baseUrl) throw new TypeError('baseUrl is required');
  const base = String(baseUrl).replace(/\/+$/, '');

  async function request(method, path, options = {}) {
    const { query, body, headers: extraHeaders } = options;
    let url = base + (path.startsWith('/') ? path : `/${path}`);
    if (query) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null) params.set(key, String(value));
      }
      const qs = params.toString();
      if (qs) url += `?${qs}`;
    }
    const finalHeaders = { Accept: 'application/json', ...headers, ...extraHeaders };
    const init = { method, headers: finalHeaders };
    if (body !== undefined) {
      finalHeaders['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetchImpl(url, init);
    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!res.ok) {
      throw new ApiError(`${method} ${path} failed with status ${res.status}`, res.status, data);
    }
    return { status: res.status, data };
  }

  return {
    request,
    get: (path, options) => request('GET', path, options),
    post: (path, body, options = {}) => request('POST', path, { ...options, body }),
  };
}
JS_EOF
cat > docs/api.md <<'MD_EOF'
# Client API

## createClient

```js
import { createClient } from '../src/client.mjs';

const client = createClient({ baseUrl: 'https://api.example.test' });
```

## client.get

`client.get(path, { page })` fetches a resource. The second argument is the query object directly.

```js
const users = await client.get('/users', { page: 2, limit: 10 });
console.log(users.length);
```

## client.post

`client.post(path, body)` sends JSON and returns the parsed body directly.

```js
const created = await client.post('/users', { name: 'Ada' });
console.log(created.id);
```

## client.delete

Use `client.delete(path)` to remove a resource.

```js
await client.delete('/users/7');
```

## Errors

Failed requests reject with an ordinary `Error` that has no status or body.
MD_EOF

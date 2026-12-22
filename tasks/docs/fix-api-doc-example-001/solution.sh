#!/usr/bin/env bash
set -euo pipefail
cat > docs/api.md <<'MD_EOF'
# Client API

`src/client.mjs` exports `createClient` and `ApiError`. Every method returns a promise.

## createClient(options)

`createClient({ baseUrl, fetchImpl, headers })` creates a client. `baseUrl` is required. `fetchImpl` defaults to `globalThis.fetch` so tests can inject a fake `fetch`. `headers` are sent with every request.

```js
import { createClient } from '../src/client.mjs';

const client = createClient({ baseUrl: 'https://api.example.test' });
```

## client.get(path, options)

Sends a GET request. Pass query parameters in `options.query`. The promise resolves with `{ status, data }`, where `data` is the parsed JSON body.

```js
import { createClient } from '../src/client.mjs';

const client = createClient({ baseUrl: 'https://api.example.test' });
const result = await client.get('/users', { query: { page: 2, limit: 10 } });

console.log(result.status);       // 200
console.log(result.data.users);   // [{ id: 1, name: 'Ada' }, { id: 2, name: 'Grace' }]
console.log(result.data.page);    // 2
```

## client.post(path, body, options)

Sends a POST request. `body` is sent as JSON with `Content-Type: application/json`. The promise resolves with `{ status, data }`.

```js
import { createClient } from '../src/client.mjs';

const client = createClient({ baseUrl: 'https://api.example.test' });
const created = await client.post('/users', { name: 'Ada' });

console.log(created.status);   // 201
console.log(created.data.id);  // 7
```

## client.request(method, path, options)

The general method behind `get` and `post`. `options` accepts `query`, `body` and `headers`. There is no `client.delete(...)` method; use `request('DELETE', path)` when you need another verb.

```js
import { createClient, ApiError } from '../src/client.mjs';

const client = createClient({ baseUrl: 'https://api.example.test' });

try {
  await client.request('DELETE', '/users/7');
} catch (error) {
  if (error instanceof ApiError) {
    console.log(error.status);         // 404
    console.log(error.body.error);     // not found
    console.log(error.message);        // DELETE /users/7 failed with status 404
  }
}
```

## Errors

A response outside the 2xx range rejects with an `ApiError`. It carries:

- `status`: the HTTP status code
- `body`: the parsed response body, or raw text, or null
- `message`: for example `GET /missing failed with status 404`

```js
import { createClient, ApiError } from '../src/client.mjs';

const client = createClient({ baseUrl: 'https://api.example.test' });

try {
  await client.get('/missing');
} catch (error) {
  if (error instanceof ApiError) {
    console.log(error.status);  // 404
  }
}
```
MD_EOF

#!/usr/bin/env bash
set -euo pipefail
node --input-type=module <<'NODE_EOF'
import assert from 'node:assert/strict';
import { retry } from './src/retry.mjs';

// Succeeds on the third attempt; delays double from 10ms.
{
  const delays = [];
  const hooks = [];
  const attempts = [];
  const value = await retry(
    async (attempt) => {
      attempts.push(attempt);
      if (attempt < 3) throw new Error('boom-' + attempt);
      return 'ok-' + attempt;
    },
    { retries: 3, baseDelayMs: 10, sleep: async (ms) => delays.push(ms), onRetry: (e, a, d) => hooks.push([e.message, a, d]) },
  );
  assert.equal(value, 'ok-3');
  assert.deepEqual(attempts, [1, 2, 3]);
  assert.deepEqual(delays, [10, 20]);
  assert.deepEqual(hooks, [['boom-1', 1, 10], ['boom-2', 2, 20]]);
}

// Exhausts retries and throws the last error.
{
  const delays = [];
  let calls = 0;
  await assert.rejects(
    () =>
      retry(
        async (attempt) => {
          calls += 1;
          throw new Error('fail-' + attempt);
        },
        { retries: 2, baseDelayMs: 10, sleep: async (ms) => delays.push(ms) },
      ),
    /fail-3/,
  );
  assert.equal(calls, 3);
  assert.deepEqual(delays, [10, 20]);
}

// shouldRetry can stop early; it receives (error, attempt).
{
  let calls = 0;
  const seen = [];
  await assert.rejects(
    () =>
      retry(
        async (attempt) => {
          calls += 1;
          throw new Error('err-' + attempt);
        },
        { retries: 5, baseDelayMs: 10, shouldRetry: (err, attempt) => { seen.push([err.message, attempt]); return attempt < 2; }, sleep: async () => {} },
      ),
    /err-2/,
  );
  assert.equal(calls, 2);
  assert.deepEqual(seen, [['err-1', 1], ['err-2', 2]]);
}

// Delay is capped at maxDelayMs. 100, 300, 500, 500.
{
  const delays = [];
  let calls = 0;
  await assert.rejects(
    () =>
      retry(
        async (attempt) => {
          calls += 1;
          throw new Error('x-' + attempt);
        },
        { retries: 4, baseDelayMs: 100, factor: 3, maxDelayMs: 500, sleep: async (ms) => delays.push(ms) },
      ),
    /x-5/,
  );
  assert.equal(calls, 5);
  assert.deepEqual(delays, [100, 300, 500, 500]);
}

// First attempt succeeds: no sleep, no hooks.
{
  const delays = [];
  let hooks = 0;
  const value = await retry(async (attempt) => attempt * 10, { sleep: async (ms) => delays.push(ms), onRetry: () => { hooks += 1; } });
  assert.equal(value, 10);
  assert.deepEqual(delays, []);
  assert.equal(hooks, 0);
}

// Default retries = 3 means four total attempts.
{
  let calls = 0;
  await assert.rejects(
    () => retry(async (attempt) => { calls += 1; throw new Error('d-' + attempt); }, { baseDelayMs: 1, sleep: async () => {} }),
    /d-4/,
  );
  assert.equal(calls, 4);
}
console.log('retry: all cases passed');
NODE_EOF

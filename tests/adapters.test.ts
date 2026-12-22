import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  ADAPTERS,
  adapterIds,
  getAdapter,
  listAdapters,
  claudeCode,
  codex,
  cursor,
  opencode,
  scripted,
  claudeCodeArgs,
  codexArgs,
  cursorArgs,
  opencodeArgs,
  parseClaudeCodeOutput,
  parseCodexOutput,
  parseCursorOutput,
  parseOpencodeOutput,
  detectClaudeCode,
  detectCodex,
  detectCursor,
  detectOpencode,
  findCursorBinary,
  skillBoostFromContent,
  solveProbability,
} from '../src/runner/adapters/index.js';
import { clampLog, findLastJsonObject, parseNdjson, shellQuote } from '../src/runner/adapters/util.js';
import { UsageError, SkillproofError } from '../src/core/errors.js';
import type {
  AdapterOptions,
  ExecOptions,
  ExecResult,
  InstalledSkill,
  Sandbox,
  Task,
} from '../src/core/types.js';

/* ------------------------------------------------------------------ */
/* Test helpers                                                        */
/* ------------------------------------------------------------------ */

const TMP_ROOT = mkdtempSync(join(tmpdir(), 'skillproof-adapters-test-'));
after(() => {
  rmSync(TMP_ROOT, { recursive: true, force: true });
});

let tmpCounter = 0;
function newTempDir(prefix: string): string {
  const dir = join(TMP_ROOT, `${prefix}-${++tmpCounter}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function execResult(partial: Partial<ExecResult> = {}): ExecResult {
  return {
    exitCode: 0,
    stdout: '',
    stderr: '',
    timedOut: false,
    durationMs: 10,
    ...partial,
  };
}

interface Behavior {
  respond: (command: string, options?: ExecOptions) => ExecResult | Promise<ExecResult>;
  workdir?: string;
}

class FakeSandbox implements Sandbox {
  readonly kind = 'local' as const;
  readonly workdir: string;
  readonly networkEnabled = true;
  readonly calls: Array<{ command: string; options?: ExecOptions }> = [];
  readonly files: Record<string, string> = {};

  constructor(private readonly behavior: Behavior) {
    this.workdir = behavior.workdir ?? TMP_ROOT;
  }

  async exec(command: string, options?: ExecOptions): Promise<ExecResult> {
    this.calls.push(options ? { command, options } : { command });
    return this.behavior.respond(command, options);
  }

  async readFile(relPath: string): Promise<string> {
    const value = this.files[relPath];
    if (value === undefined) throw new Error(`ENOENT: ${relPath}`);
    return value;
  }

  async writeFile(relPath: string, content: string | Buffer): Promise<void> {
    this.files[relPath] = typeof content === 'string' ? content : content.toString('utf8');
  }

  async copyIn(): Promise<void> {
    /* not used by adapters */
  }

  async exists(relPath: string): Promise<boolean> {
    return relPath in this.files;
  }

  async listFiles(): Promise<string[]> {
    return Object.keys(this.files);
  }

  async destroy(): Promise<void> {
    /* nothing to clean up */
  }
}

interface StubOptions {
  stdout?: string;
  stderr?: string;
  exit?: number;
  argsFile?: string;
  version?: string;
}

/** Create an executable stub CLI in `dir` that records its args and prints canned output. */
function makeStub(dir: string, name: string, opts: StubOptions = {}): string {
  const argsLine = opts.argsFile
    ? `node -e 'const fs=require("fs");fs.writeFileSync(process.argv[1], JSON.stringify(process.argv.slice(2)))' ${shellQuote(opts.argsFile)} "$@"`
    : '';
  const script = `#!/bin/sh
if [ "$1" = "--version" ]; then
  echo "${opts.version ?? `${name} 1.0.0`}"
  exit 0
fi
${argsLine}
cat <<'STUB_OUT_EOF'
${opts.stdout ?? ''}
STUB_OUT_EOF
cat <<'STUB_ERR_EOF' >&2
${opts.stderr ?? ''}
STUB_ERR_EOF
exit ${opts.exit ?? 0}
`;
  const file = join(dir, name);
  writeFileSync(file, script, 'utf8');
  chmodSync(file, 0o755);
  return file;
}

/** A sandbox that runs the command line on the host through bash with a stub-first PATH. */
function hostSandbox(stubDir: string, extraPath = ''): FakeSandbox {
  const home = newTempDir('home');
  return new FakeSandbox({
    workdir: home,
    respond: (command, options) => {
      const started = Date.now();
      const res = spawnSync('bash', ['-c', command], {
        cwd: home,
        env: {
          PATH: `${stubDir}:${extraPath ? `${extraPath}:` : ''}${process.env.PATH ?? '/usr/bin:/bin'}`,
          HOME: home,
          ...(options?.env ?? {}),
        },
        encoding: 'utf8',
        timeout: options?.timeoutMs ?? 10000,
      });
      const timedOut = Boolean(res.error && (res.error as NodeJS.ErrnoException).code === 'ETIMEDOUT');
      return {
        exitCode: res.status ?? (res.error ? 127 : 1),
        stdout: res.stdout ?? '',
        stderr: res.stderr ?? '',
        timedOut,
        durationMs: Date.now() - started,
      };
    },
  });
}

function readArgs(file: string): string[] {
  return JSON.parse(spawnSync('cat', [file], { encoding: 'utf8' }).stdout) as string[];
}

function makeOptions(partial: Partial<AdapterOptions> = {}): AdapterOptions {
  return {
    prompt: 'Fix the failing test.',
    model: 'default',
    limits: { steps: 25, seconds: 120 },
    env: {},
    run: 1,
    ...partial,
  };
}

function makeTask(partial: Partial<Task> = {}): Task {
  return {
    id: 'implement-slugify-001',
    title: 'Implement slugify',
    category: 'coding',
    goal: 'Implement slugify.',
    difficulty: 'easy',
    tags: [],
    limits: { steps: 30, seconds: 180 },
    sim: { baseline: 0.5 },
    dir: '/nonexistent/task',
    hasSolution: true,
    ...partial,
  };
}

function baseEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: '' };
  for (const [key, value] of Object.entries(overrides)) env[key] = value;
  return env;
}

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

describe('adapter registry', () => {
  it('exposes the five documented adapters in order', () => {
    assert.deepEqual(adapterIds(), ['claude-code', 'codex', 'cursor', 'opencode', 'scripted']);
    assert.deepEqual(Object.keys(ADAPTERS), adapterIds());
    assert.equal(listAdapters().length, 5);
    assert.deepEqual(listAdapters().map((a) => a.name), adapterIds());
  });

  it('matches the contract table (skill dirs, models, env, simulated)', () => {
    assert.equal(claudeCode.skillDir, '.claude/skills');
    assert.equal(codex.skillDir, '.agents/skills');
    assert.equal(cursor.skillDir, '.cursor/skills');
    assert.equal(opencode.skillDir, '.opencode/skills');
    assert.equal(scripted.skillDir, '.skillproof-skill');

    assert.equal(claudeCode.defaultModel, 'default');
    assert.equal(codex.defaultModel, 'default');
    assert.equal(cursor.defaultModel, 'default');
    assert.equal(opencode.defaultModel, 'default');
    assert.equal(scripted.defaultModel, 'sim-1');

    assert.deepEqual(claudeCode.requiredEnv, ['ANTHROPIC_API_KEY']);
    assert.deepEqual(codex.requiredEnv, ['CODEX_API_KEY']);
    assert.deepEqual(cursor.requiredEnv, ['CURSOR_API_KEY']);
    assert.deepEqual(opencode.requiredEnv, []);
    assert.deepEqual(scripted.requiredEnv, []);

    assert.equal(claudeCode.simulated, false);
    assert.equal(codex.simulated, false);
    assert.equal(cursor.simulated, false);
    assert.equal(opencode.simulated, false);
    assert.equal(scripted.simulated, true);
  });

  it('getAdapter returns by id (trimmed, case-insensitive) and throws UsageError on unknown ids', () => {
    assert.equal(getAdapter('claude-code'), claudeCode);
    assert.equal(getAdapter('  Codex '), codex);
    assert.equal(getAdapter('scripted'), scripted);

    assert.throws(
      () => getAdapter('gpt-9000'),
      (err: unknown) => {
        assert.ok(err instanceof UsageError);
        assert.ok(err instanceof SkillproofError);
        assert.equal(err.exitCode, 2);
        assert.match(err.message, /Unknown adapter "gpt-9000"/);
        assert.match(err.hint ?? '', /claude-code, codex, cursor, opencode, scripted/);
        return true;
      },
    );
    assert.throws(() => getAdapter(''), UsageError);
    assert.throws(() => getAdapter('toString'), UsageError);
  });
});

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

describe('adapter helpers', () => {
  it('shellQuote survives bash with quotes, newlines, substitutions and backslashes', () => {
    const values = [
      `simple`,
      `it's`,
      `a "double" and 'single'`,
      'line one\nline two\n',
      '$(touch /tmp/should-not-exist) `echo hi` $HOME ${PATH}',
      'back\\slash \\n literal',
      `semi; colon && pipe | amp & redirect > < * ? [a] {b} (c) # hash ! bang`,
      'unicode: café — ✓',
      '',
    ];
    for (const value of values) {
      const res = spawnSync('bash', ['-c', `printf '%s' ${shellQuote(value)}`], { encoding: 'utf8' });
      assert.equal(res.status, 0);
      assert.equal(res.stdout, value, `round-trip failed for ${JSON.stringify(value)}`);
    }
    assert.equal(shellQuote(''), "''");
    assert.equal(shellQuote(`it's`), `'it'\\''s'`);
  });

  it('findLastJsonObject finds JSON after noise, with nested braces and quotes', () => {
    const inline = findLastJsonObject('{"a":1,"b":{"c":2}}');
    assert.deepEqual(inline, { a: 1, b: { c: 2 } });

    const noisy = findLastJsonObject('warning: deprecated flag\nsome info\n{"result":"use {braces} and \\"quotes\\" ok","n":3}\n');
    assert.equal(noisy?.result, 'use {braces} and "quotes" ok');
    assert.equal(noisy?.n, 3);

    const lastOfTwo = findLastJsonObject('{"step":1}\n{"step":2}\n');
    assert.equal(lastOfTwo?.step, 2);

    assert.equal(findLastJsonObject('no json at all {broken'), null);
    assert.equal(findLastJsonObject(''), null);
    const braceInString = findLastJsonObject('{ "a": [1,2,3], "b": "}" }');
    assert.deepEqual(braceInString, { a: [1, 2, 3], b: '}' });
    assert.equal(findLastJsonObject('{"a": 1, "b": [1, 2'), null);
  });

  it('parseNdjson separates JSON events from noise', () => {
    const res = parseNdjson('banner text\n{"type":"a","n":1}\n\nnot json\n{"type":"b"}\n{"broken\n');
    assert.deepEqual(res.events, [{ type: 'a', n: 1 }, { type: 'b' }]);
    assert.deepEqual(res.noise, ['banner text', 'not json', '{"broken']);
  });

  it('clampLog caps long logs and keeps head and tail', () => {
    const long = `HEAD-${'x'.repeat(20000)}-TAIL`;
    const out = clampLog([long]);
    assert.ok(out.length <= 8000, `length ${out.length} should be <= 8000`);
    assert.ok(out.startsWith('HEAD-'));
    assert.ok(out.endsWith('-TAIL'));
    assert.match(out, /\[log truncated\]/);
    assert.equal(clampLog(['  ', 'a', '', 'b  ']), 'a\nb');
  });
});

/* ------------------------------------------------------------------ */
/* Claude Code                                                         */
/* ------------------------------------------------------------------ */

describe('claude-code adapter', () => {
  const canned = JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'Fixed the test suite.',
    usage: {
      input_tokens: 1000,
      cache_read_input_tokens: 200,
      cache_creation_input_tokens: 50,
      output_tokens: 300,
    },
    num_turns: 7,
    total_cost_usd: 0.0123,
  });

  it('builds the documented arguments and omits the model flag when default', () => {
    const def = claudeCodeArgs({ prompt: 'do it', model: 'default', limits: { steps: 25, seconds: 60 } });
    assert.deepEqual(def, [
      '-p',
      'do it',
      '--output-format',
      'json',
      '--permission-mode',
      'bypassPermissions',
      '--max-turns',
      '25',
    ]);
    const custom = claudeCodeArgs({ prompt: 'do it', model: 'opus', limits: { steps: 7, seconds: 60 } });
    assert.deepEqual(custom.slice(-2), ['--model', 'opus']);
    assert.equal(custom[custom.indexOf('--max-turns') + 1], '7');
  });

  it('parses JSON output (with a warning line before it)', () => {
    const res = parseClaudeCodeOutput(execResult({ stdout: `warning: something\n${canned}\n` }), 'sonnet');
    assert.equal(res.success, true);
    assert.equal(res.tokensIn, 1250);
    assert.equal(res.tokensOut, 300);
    assert.equal(res.steps, 7);
    assert.equal(res.costUsd, 0.0123);
    assert.equal(res.seconds, 0);
    assert.equal(res.model, 'sonnet');
    assert.equal(res.error, undefined);
    assert.match(res.log, /Fixed the test suite\./);
    assert.match(res.log, /tokens_in=1250/);
    assert.match(res.log, /cache_read=200/);
  });

  it('flags reported errors, non-zero exits and timeouts', () => {
    const isError = parseClaudeCodeOutput(
      execResult({ stdout: JSON.stringify({ type: 'result', subtype: 'error_max_turns', is_error: true, result: 'hit limit', usage: { input_tokens: 10, output_tokens: 5 }, num_turns: 25 }) }),
    );
    assert.equal(isError.success, false);
    assert.match(isError.error ?? '', /error_max_turns/);

    const badExit = parseClaudeCodeOutput(execResult({ stdout: canned, exitCode: 1 }));
    assert.equal(badExit.success, false);
    assert.match(badExit.error ?? '', /exited with code 1/);

    const timedOut = parseClaudeCodeOutput(execResult({ stdout: '', timedOut: true, exitCode: 1 }));
    assert.equal(timedOut.success, false);
    assert.equal(timedOut.timedOut, true);
    assert.match(timedOut.error ?? '', /timed out/i);
    assert.equal(timedOut.tokensIn, 0);

    const garbage = parseClaudeCodeOutput(execResult({ stdout: 'not json', stderr: 'boom' }));
    assert.equal(garbage.success, false);
    assert.match(garbage.error ?? '', /did not return JSON/);
    assert.match(garbage.log, /\[stderr\] boom/);
  });

  it('quotes the prompt safely through a stub CLI, forwards only its key, and never logs the key', async () => {
    const dir = newTempDir('claude-stub');
    const argsFile = join(dir, 'args.json');
    makeStub(dir, 'claude', { stdout: `debug line\n${canned}`, argsFile, version: 'claude 9.9.9' });
    const sandbox = hostSandbox(dir);
    const marker = join(dir, 'pwned');
    const prompt = `Fix "quotes" and 'single'\n$(touch ${marker})\n\`touch ${marker}\`; echo done`;

    const res = await claudeCode.run(makeTask(), null, sandbox, makeOptions({
      prompt,
      env: { ANTHROPIC_API_KEY: 'sk-ant-super-secret', OPENAI_API_KEY: 'sk-other', HOME: '/real/home' },
    }));

    assert.equal(sandbox.calls.length, 1);
    const call = sandbox.calls[0]!;
    assert.deepEqual(call.options?.env, { ANTHROPIC_API_KEY: 'sk-ant-super-secret' });
    assert.equal(call.options?.cwd, '.');
    assert.equal(call.options?.timeoutMs, 125_000);

    const args = readArgs(argsFile);
    assert.equal(args[0], '-p');
    assert.equal(args[1], prompt); // passed intact as one argv entry, never evaluated by the shell
    assert.ok(args.includes('--output-format'));
    assert.equal(args[args.indexOf('--output-format') + 1], 'json');
    assert.equal(args[args.indexOf('--permission-mode') + 1], 'bypassPermissions');
    assert.equal(args[args.indexOf('--max-turns') + 1], '25');
    assert.ok(!args.includes('--model'));
    assert.equal(existsSync(marker), false, 'prompt substitution must not execute');

    assert.equal(res.success, true);
    assert.equal(res.tokensIn, 1250);
    assert.equal(res.tokensOut, 300);
    assert.equal(res.steps, 7);
    assert.equal(res.costUsd, 0.0123);
    assert.ok(!res.log.includes('sk-ant-super-secret'));
  });

  it('adds --model for a custom model and turns exec failures into an error result', async () => {
    const dir = newTempDir('claude-stub-model');
    const argsFile = join(dir, 'args.json');
    makeStub(dir, 'claude', { stdout: canned, argsFile });
    const sandbox = hostSandbox(dir);
    await claudeCode.run(makeTask(), null, sandbox, makeOptions({ model: 'sonnet', env: { ANTHROPIC_API_KEY: 'k' } }));
    const args = readArgs(argsFile);
    assert.equal(args[args.indexOf('--model') + 1], 'sonnet');

    const throwing = new FakeSandbox({ respond: () => { throw new Error('spawn EACCES'); } });
    const res = await claudeCode.run(makeTask(), null, throwing, makeOptions());
    assert.equal(res.success, false);
    assert.match(res.error ?? '', /Could not start Claude Code: spawn EACCES/);
  });
});

/* ------------------------------------------------------------------ */
/* Codex                                                               */
/* ------------------------------------------------------------------ */

describe('codex adapter', () => {
  const ndjson = [
    JSON.stringify({ type: 'thread.started', thread_id: 't1' }),
    JSON.stringify({ type: 'turn.started' }),
    JSON.stringify({ type: 'item.completed', item: { id: 'i1', type: 'reasoning', text: 'thinking' } }),
    JSON.stringify({ type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: 'Working on it.' } }),
    JSON.stringify({ type: 'item.completed', item: { id: 'i3', type: 'command_execution', command: 'node --test', exit_code: 1 } }),
    JSON.stringify({ type: 'item.completed', item: { id: 'i4', type: 'file_change', changes: [] } }),
    JSON.stringify({ type: 'item.completed', item: { id: 'i5', type: 'todo_list', items: [] } }),
    JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 800, cached_input_tokens: 100, output_tokens: 250, reasoning_output_tokens: 30 } }),
    JSON.stringify({ type: 'item.completed', item: { id: 'i6', type: 'mcp_tool_call', tool: 'search' } }),
    JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 400, cached_input_tokens: 0, output_tokens: 100, reasoning_output_tokens: 0 } }),
    JSON.stringify({ type: 'item.completed', item: { id: 'i7', type: 'agent_message', text: 'All done.' } }),
  ].join('\n');

  it('builds the documented arguments', () => {
    const def = codexArgs({ prompt: 'do it', model: 'default' });
    assert.deepEqual(def, [
      'exec',
      'do it',
      '--json',
      '--cd',
      '.',
      '--skip-git-repo-check',
      '--sandbox',
      'workspace-write',
      '--ask-for-approval',
      'never',
    ]);
    const custom = codexArgs({ prompt: 'do it', model: 'gpt-5-codex' });
    assert.deepEqual(custom.slice(-2), ['--model', 'gpt-5-codex']);
  });

  it('parses NDJSON: sums usage, counts agentic items as steps, collects messages', () => {
    const res = parseCodexOutput(execResult({ stdout: `${ndjson}\n` }), 'gpt-5-codex');
    assert.equal(res.success, true);
    assert.equal(res.tokensIn, 1200);
    assert.equal(res.tokensOut, 350);
    assert.equal(res.steps, 3); // command_execution + file_change + mcp_tool_call
    assert.equal(res.costUsd, undefined);
    assert.equal(res.model, 'gpt-5-codex');
    assert.equal(res.error, undefined);
    assert.match(res.log, /Working on it\./);
    assert.match(res.log, /All done\./);
    assert.match(res.log, /cached_tokens=100/);
    assert.match(res.log, /steps=3/);
  });

  it('falls back to turn count for steps and flags turn.failed / errors / noise-only output', () => {
    const turnsOnly = [
      JSON.stringify({ type: 'turn.started' }),
      JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 50, output_tokens: 10 } }),
      JSON.stringify({ type: 'turn.started' }),
      JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 60, output_tokens: 20 } }),
    ].join('\n');
    const res = parseCodexOutput(execResult({ stdout: turnsOnly }));
    assert.equal(res.steps, 2);
    assert.equal(res.tokensIn, 110);
    assert.equal(res.tokensOut, 30);

    const failed = parseCodexOutput(
      execResult({ stdout: `${JSON.stringify({ type: 'turn.failed', error: { message: 'rate limit reached' } })}\n`, exitCode: 1 }),
    );
    assert.equal(failed.success, false);
    assert.match(failed.error ?? '', /rate limit reached/);
    assert.match(failed.error ?? '', /exited with code 1/);

    const noise = parseCodexOutput(execResult({ stdout: 'just some text\nmore text' }));
    assert.equal(noise.success, false);
    assert.match(noise.error ?? '', /did not return JSON events/);
    assert.equal(noise.tokensIn, 0);
  });

  it('runs through a stub CLI, forwards only codex keys, and passes the prompt as one argument', async () => {
    const dir = newTempDir('codex-stub');
    const argsFile = join(dir, 'args.json');
    makeStub(dir, 'codex', { stdout: `banner\n${ndjson}`, argsFile, version: 'codex 0.50.0' });
    const sandbox = hostSandbox(dir);
    const prompt = `Solve "this"\n$(touch ${join(dir, 'nope')})`;
    const res = await codex.run(makeTask(), null, sandbox, makeOptions({
      prompt,
      model: 'gpt-5-codex',
      env: { CODEX_API_KEY: 'codex-key', OPENAI_API_KEY: 'openai-key', GITHUB_TOKEN: 'gh-token', ANTHROPIC_API_KEY: 'ant-key' },
    }));

    const call = sandbox.calls[0]!;
    assert.deepEqual(call.options?.env, { CODEX_API_KEY: 'codex-key', OPENAI_API_KEY: 'openai-key' });
    const args = readArgs(argsFile);
    assert.equal(args[0], 'exec');
    assert.equal(args[1], prompt);
    assert.equal(args[args.indexOf('--sandbox') + 1], 'workspace-write');
    assert.equal(args[args.indexOf('--ask-for-approval') + 1], 'never');
    assert.equal(args[args.indexOf('--model') + 1], 'gpt-5-codex');
    assert.equal(existsSync(join(dir, 'nope')), false);

    assert.equal(res.success, true);
    assert.equal(res.tokensIn, 1200);
    assert.equal(res.tokensOut, 350);
    assert.equal(res.steps, 3);
    assert.ok(!res.log.includes('codex-key'));
  });
});

/* ------------------------------------------------------------------ */
/* Cursor                                                              */
/* ------------------------------------------------------------------ */

describe('cursor adapter', () => {
  it('builds the documented arguments', () => {
    const def = cursorArgs({ prompt: 'do it', model: 'default' });
    assert.deepEqual(def, ['-p', 'do it', '--output-format', 'json', '--force', '--trust', '--workspace', '.']);
    const custom = cursorArgs({ prompt: 'do it', model: 'gpt-5' });
    assert.deepEqual(custom.slice(-2), ['--model', 'gpt-5']);
  });

  it('parses JSON output and notes that tokens are not reported', () => {
    const res = parseCursorOutput(
      execResult({
        stdout: JSON.stringify({
          type: 'result',
          subtype: 'success',
          is_error: false,
          duration_ms: 4200,
          duration_api_ms: 3900,
          result: 'Done with the task.',
          session_id: 's-1',
          request_id: 'r-1',
        }),
      }),
    );
    assert.equal(res.success, true);
    assert.equal(res.tokensIn, 0);
    assert.equal(res.tokensOut, 0);
    assert.equal(res.steps, 1);
    assert.equal(res.seconds, 4.2);
    assert.match(res.log, /Done with the task\./);
    assert.match(res.log, /not reported by the Cursor CLI/);
    assert.equal(res.error, undefined);

    const withUsage = parseCursorOutput(
      execResult({ stdout: JSON.stringify({ is_error: false, duration_ms: 1000, result: 'ok', usage: { input_tokens: 120, output_tokens: 30 } }) }),
    );
    assert.equal(withUsage.tokensIn, 120);
    assert.equal(withUsage.tokensOut, 30);
    assert.ok(!withUsage.log.includes('not reported'));

    const failed = parseCursorOutput(execResult({ stdout: JSON.stringify({ is_error: true, subtype: 'error', result: 'denied', duration_ms: 10 }) }));
    assert.equal(failed.success, false);
    assert.match(failed.error ?? '', /reported/);

    const fakeSuccess = parseCursorOutput(execResult({ stdout: JSON.stringify({ is_error: false, result: 'ok', usage: { input_tokens: 1, output_tokens: 1 }, total_cost_usd: 0.5 }) }));
    assert.equal(fakeSuccess.costUsd, 0.5); // tolerated when present
  });

  it('prefers `agent`, falls back to `cursor-agent`, and fails clearly when neither exists', async () => {
    const dirAgent = newTempDir('cursor-agent-stub');
    const argsFile = join(dirAgent, 'args.json');
    makeStub(dirAgent, 'agent', {
      stdout: JSON.stringify({ is_error: false, duration_ms: 2100, result: 'fixed' }),
      argsFile,
      version: 'agent 2026.01',
    });
    const sandbox = hostSandbox(dirAgent);
    const res = await cursor.run(makeTask(), null, sandbox, makeOptions({
      prompt: `Quote "this" and 'that'`,
      env: { CURSOR_API_KEY: 'cursor-key', ANTHROPIC_API_KEY: 'nope', PATH: `${dirAgent}:/usr/bin:/bin` },
    }));
    assert.equal(res.success, true);
    assert.equal(res.seconds, 2.1);
    const args = readArgs(argsFile);
    assert.equal(args[0], '-p');
    assert.equal(args[1], `Quote "this" and 'that'`);
    assert.deepEqual(sandbox.calls[0]!.options?.env, { CURSOR_API_KEY: 'cursor-key' });

    // Only the legacy `cursor-agent` alias exists.
    const dirLegacy = newTempDir('cursor-legacy-stub');
    makeStub(dirLegacy, 'cursor-agent', { stdout: JSON.stringify({ is_error: false, duration_ms: 1000, result: 'legacy ok' }), version: 'cursor-agent 1.0' });
    assert.equal(findCursorBinary({ PATH: dirLegacy }), join(dirLegacy, 'cursor-agent'));
    const legacySandbox = hostSandbox(dirLegacy);
    const legacy = await cursor.run(makeTask(), null, legacySandbox, makeOptions({
      env: { CURSOR_API_KEY: 'k', PATH: `${dirLegacy}:/usr/bin:/bin` },
    }));
    assert.equal(legacy.success, true);
    assert.match(legacy.log, /legacy ok/);

    // No binary at all -> no exec attempted, descriptive error.
    const emptyDir = newTempDir('cursor-empty');
    const emptySandbox = new FakeSandbox({ respond: () => execResult() });
    const missing = await cursor.run(makeTask(), null, emptySandbox, makeOptions({ env: { PATH: emptyDir } }));
    assert.equal(missing.success, false);
    assert.match(missing.error ?? '', /not installed/);
    assert.equal(emptySandbox.calls.length, 0);
  });
});

/* ------------------------------------------------------------------ */
/* OpenCode                                                            */
/* ------------------------------------------------------------------ */

describe('opencode adapter', () => {
  const ndjson = [
    JSON.stringify({ type: 'step_start', part: { type: 'step-start' } }),
    JSON.stringify({ type: 'text', part: { text: 'Plan ready.' } }),
    JSON.stringify({ type: 'tool_use', part: { tool: 'bash', input: { command: 'ls' } } }),
    JSON.stringify({ type: 'step_finish', part: { reason: 'tool-calls', cost: 0.02, tokens: { input: 500, output: 100, reasoning: 20, cache: { read: 30, write: 10 } } } }),
    JSON.stringify({ type: 'step_finish', part: { reason: 'stop', cost: 0.01, tokens: { input: 300, output: 50, reasoning: 0, cache: { read: 0, write: 0 } } } }),
  ].join('\n');

  it('builds the documented arguments', () => {
    const def = opencodeArgs({ prompt: 'do it', model: 'default' });
    assert.deepEqual(def, ['run', 'do it', '--standalone', '--dir', '.', '--auto', '--format', 'json']);
    const custom = opencodeArgs({ prompt: 'do it', model: 'anthropic/claude-sonnet-4-5' });
    assert.deepEqual(custom.slice(-2), ['--model', 'anthropic/claude-sonnet-4-5']);
  });

  it('parses step_finish events, token breakdown, cost and steps', () => {
    const res = parseOpencodeOutput(execResult({ stdout: `${ndjson}\n` }), 'anthropic/claude-sonnet-4-5');
    assert.equal(res.success, true);
    assert.equal(res.steps, 2);
    assert.equal(res.tokensIn, 840); // (500 + 30 + 10) + 300
    assert.equal(res.tokensOut, 170); // (100 + 20) + 50
    assert.equal(res.costUsd, 0.03);
    assert.equal(res.model, 'anthropic/claude-sonnet-4-5');
    assert.equal(res.error, undefined);
    assert.match(res.log, /Plan ready\./);
    assert.match(res.log, /\[tool\] bash/);
    assert.match(res.log, /tokens_in=840/);
  });

  it('flags error events, non-JSON output and non-zero exits', () => {
    const failed = parseOpencodeOutput(
      execResult({
        stdout: `${JSON.stringify({ type: 'text', part: { text: 'trying' } })}\n${JSON.stringify({ type: 'error', error: { data: { message: 'model not found' } } })}\n`,
        exitCode: 1,
      }),
    );
    assert.equal(failed.success, false);
    assert.match(failed.error ?? '', /model not found/);
    assert.match(failed.error ?? '', /exited with code 1/);

    const garbage = parseOpencodeOutput(execResult({ stdout: 'plain text only', stderr: 'warn' }));
    assert.equal(garbage.success, false);
    assert.match(garbage.error ?? '', /did not return JSON events/);
    assert.match(garbage.log, /\[stderr\] warn/);
  });

  it('runs through a stub CLI, forwards provider keys only, and passes the model flag', async () => {
    const dir = newTempDir('opencode-stub');
    const argsFile = join(dir, 'args.json');
    makeStub(dir, 'opencode', { stdout: ndjson, argsFile, version: 'opencode 2.0.0' });
    const sandbox = hostSandbox(dir);
    const res = await opencode.run(makeTask(), null, sandbox, makeOptions({
      prompt: `Do "it"\nnow`,
      model: 'anthropic/claude-sonnet-4-5',
      env: {
        ANTHROPIC_API_KEY: 'a-key',
        OPENAI_API_KEY: 'o-key',
        OPENCODE_API_KEY: 'oc-key',
        GITHUB_TOKEN: 'gh-token',
        CURSOR_API_KEY: 'c-key',
        HOME: '/real/home',
      },
    }));

    const call = sandbox.calls[0]!;
    // Every provider key from PROVIDER_ENV_KEYS is forwarded; unrelated variables are not.
    assert.deepEqual(call.options?.env, {
      ANTHROPIC_API_KEY: 'a-key',
      OPENAI_API_KEY: 'o-key',
      CURSOR_API_KEY: 'c-key',
      OPENCODE_API_KEY: 'oc-key',
    });
    const forwarded = call.options?.env as Record<string, string> | undefined;
    assert.equal(forwarded?.GITHUB_TOKEN, undefined);
    assert.equal(forwarded?.HOME, undefined);
    const args = readArgs(argsFile);
    assert.equal(args[0], 'run');
    assert.equal(args[1], `Do "it"\nnow`);
    assert.equal(args[args.indexOf('--standalone') + 1], '--dir');
    assert.equal(args[args.indexOf('--dir') + 1], '.');
    assert.ok(args.includes('--auto'));
    assert.equal(args[args.indexOf('--format') + 1], 'json');
    assert.equal(args[args.indexOf('--model') + 1], 'anthropic/claude-sonnet-4-5');

    assert.equal(res.success, true);
    assert.equal(res.tokensIn, 840);
    assert.equal(res.tokensOut, 170);
    assert.equal(res.costUsd, 0.03);
    assert.ok(!res.log.includes('a-key'));
  });
});

/* ------------------------------------------------------------------ */
/* Scripted simulator                                                  */
/* ------------------------------------------------------------------ */

describe('scripted simulator adapter', () => {
  const longSkillMd = `# Example skill\n\n${Array.from({ length: 600 }, (_, i) => `word${i}`).join(' ')}\n`;

  function simSandbox(opts: { skillMd?: string; solutionExit?: number } = {}): FakeSandbox {
    const sandbox = new FakeSandbox({
      respond: (command) => {
        if (command.includes('solution.sh')) {
          return execResult({ exitCode: opts.solutionExit ?? 0, stdout: 'solution applied' });
        }
        return execResult({ stdout: 'unexpected command' });
      },
    });
    sandbox.files['.skillproof-skill/pdf/SKILL.md'] = opts.skillMd ?? longSkillMd;
    return sandbox;
  }

  it('is always available and declares itself simulated', async () => {
    const availability = await scripted.detect();
    assert.equal(availability.available, true);
    assert.equal(availability.installed, true);
    assert.deepEqual(availability.missing, []);
    assert.equal(scripted.simulated, true);
  });

  it('is deterministic for the same skill, task, side and run index', async () => {
    const task = makeTask();
    const skill: InstalledSkill = { name: 'pdf', sandboxPath: '.skillproof-skill/pdf' };
    const opts = makeOptions({ run: 3 });
    const a = await scripted.run(task, skill, simSandbox(), opts);
    const b = await scripted.run(task, skill, simSandbox(), opts);
    assert.deepEqual(a, b);
    assert.match(a.log, /\[scripted\] side=skill task=implement-slugify-001 run=3 solved=(true|false)/);
    assert.match(a.log, /skill=pdf words=60[0-9] skill_tokens=/);
    assert.equal(a.model, 'sim-1');

    // A different run index uses a different draw.
    const results = new Set<string>();
    for (let run = 1; run <= 12; run++) {
      const r = await scripted.run(task, skill, simSandbox(), makeOptions({ run }));
      results.add(`${r.success}|${r.tokensIn}|${r.steps}|${r.seconds}`);
    }
    assert.ok(results.size > 3, 'runs should vary across run indexes');
  });

  it('bases solved runs on probability, applies solution.sh only when solved, and keeps success tied to it', async () => {
    const task = makeTask({ sim: { baseline: 0.5 } });
    const skill: InstalledSkill = { name: 'pdf', sandboxPath: '.skillproof-skill/pdf' };
    let solvedCount = 0;
    let unsolvedCount = 0;
    for (let run = 1; run <= 20; run++) {
      const sandbox = simSandbox();
      const res = await scripted.run(task, skill, sandbox, makeOptions({ run }));
      const solved = /solved=true/.test(res.log);
      const solutionCalls = sandbox.calls.filter((c) => c.command.includes('solution.sh'));
      const pMatch = res.log.match(/p=([0-9.]+)/);
      assert.ok(pMatch, 'log contains p');
      const p = Number(pMatch[1]);
      assert.ok(p >= 0.32 && p <= 0.68, `p=${p} should be baseline + boost in [0.32, 0.68]`);
      if (solved) {
        solvedCount++;
        assert.equal(solutionCalls.length, 1);
        assert.match(solutionCalls[0]!.command, /^bash '\.skillproof-tests\/implement-slugify-001\/solution\.sh'$/);
        assert.equal(res.success, true);
        assert.equal(res.error, undefined);
      } else {
        unsolvedCount++;
        assert.equal(solutionCalls.length, 0);
        assert.equal(res.success, false);
      }
    }
    assert.ok(solvedCount > 0 && unsolvedCount > 0, `expected both outcomes, got solved=${solvedCount} unsolved=${unsolvedCount}`);
  });

  it('makes the skill side pay tokens for reading the skill', async () => {
    const task = makeTask({ sim: { baseline: 0.4 } });
    const skill: InstalledSkill = { name: 'pdf', sandboxPath: '.skillproof-skill/pdf' };
    let baseTokens = 0;
    let skillTokens = 0;
    const N = 20;
    for (let run = 1; run <= N; run++) {
      const baseline = await scripted.run(task, null, simSandbox(), makeOptions({ run }));
      const withSkill = await scripted.run(task, skill, simSandbox(), makeOptions({ run }));
      baseTokens += baseline.tokensIn;
      skillTokens += withSkill.tokensIn;
      assert.ok(baseline.steps >= 6 && baseline.steps <= 12, `baseline steps ${baseline.steps}`);
      assert.ok(withSkill.tokensOut > 0 && withSkill.seconds > 0);
      assert.match(baseline.log, /side=baseline/);
    }
    assert.ok(skillTokens / N - baseTokens / N > 400, `skill mean ${skillTokens / N} vs baseline mean ${baseTokens / N}`);
  });

  it('keeps boost in [-0.08, +0.28] and clamps probability to [0.02, 0.98]', () => {
    for (let i = 0; i < 60; i++) {
      const boost = skillBoostFromContent(`# Skill ${i}\nSome content ${i * 7919}`);
      assert.ok(boost >= -0.08 && boost <= 0.28, `boost ${boost} out of range`);
    }
    assert.equal(skillBoostFromContent('same'), skillBoostFromContent('same'));
    assert.equal(solveProbability(0.95, 0.28), 0.98);
    assert.equal(solveProbability(0.05, -0.08), 0.02);
    assert.equal(solveProbability(0.5, 0), 0.5);
  });

  it('reports solution.sh failures and missing reference solutions as errors', async () => {
    const task = makeTask({ sim: { baseline: 0.95 } });
    let checked = 0;
    for (let run = 1; run <= 40 && checked < 2; run++) {
      const sandbox = simSandbox({ solutionExit: 1 });
      const res = await scripted.run(task, null, sandbox, makeOptions({ run }));
      if (/solved=true/.test(res.log)) {
        checked++;
        assert.equal(res.success, false);
        assert.match(res.error ?? '', /solution\.sh failed \(exit 1\)/);
      }
    }
    assert.ok(checked >= 1, 'expected at least one solved run at baseline 0.95');

    let missingChecked = 0;
    for (let run = 1; run <= 40 && missingChecked < 1; run++) {
      const sandbox = simSandbox();
      const res = await scripted.run(makeTask({ sim: { baseline: 0.95 }, hasSolution: false }), null, sandbox, makeOptions({ run }));
      if (/solved=true/.test(res.log)) {
        missingChecked++;
        assert.equal(res.success, false);
        assert.match(res.error ?? '', /no reference solution/);
        assert.equal(sandbox.calls.length, 0);
      }
    }
    assert.ok(missingChecked >= 1, 'expected at least one solved run for hasSolution=false');
  });

  it('survives a skill folder without SKILL.md', async () => {
    const sandbox = new FakeSandbox({ respond: () => execResult() });
    const res = await scripted.run(makeTask(), { name: 'ghost', sandboxPath: '.skillproof-skill/ghost' }, sandbox, makeOptions({ run: 1 }));
    assert.match(res.log, /skill=ghost words=0 skill_tokens=120/);
    assert.ok(Number.isFinite(res.tokensIn) && res.tokensIn > 0);
  });
});

/* ------------------------------------------------------------------ */
/* detect()                                                            */
/* ------------------------------------------------------------------ */

describe('adapter detection', () => {
  it('claude-code: installed + key -> available; missing binary or key -> hints', () => {
    const dir = newTempDir('detect-claude');
    makeStub(dir, 'claude', { version: 'claude 2.3.4 (Claude Code)' });

    const ready = detectClaudeCode(baseEnv({ PATH: dir, ANTHROPIC_API_KEY: 'k' }));
    assert.equal(ready.installed, true);
    assert.equal(ready.available, true);
    assert.deepEqual(ready.missing, []);
    assert.match(ready.version ?? '', /claude 2\.3\.4/);
    assert.equal(ready.hint, undefined);

    const noKey = detectClaudeCode(baseEnv({ PATH: dir }));
    assert.equal(noKey.installed, true);
    assert.equal(noKey.available, false);
    assert.deepEqual(noKey.missing, ['ANTHROPIC_API_KEY']);
    assert.match(noKey.hint ?? '', /ANTHROPIC_API_KEY/);

    const noBin = detectClaudeCode(baseEnv({ PATH: join(dir, 'nope'), ANTHROPIC_API_KEY: 'k' }));
    assert.equal(noBin.installed, false);
    assert.equal(noBin.available, false);
    assert.ok(noBin.missing.includes('claude'));
    assert.match(noBin.hint ?? '', /npm install -g @anthropic-ai\/claude-code/);
  });

  it('codex: accepts CODEX_API_KEY or OPENAI_API_KEY', () => {
    const dir = newTempDir('detect-codex');
    makeStub(dir, 'codex', { version: 'codex-cli 0.1.0' });

    const codexKey = detectCodex(baseEnv({ PATH: dir, CODEX_API_KEY: 'k' }));
    assert.equal(codexKey.available, true);
    assert.equal(codexKey.installed, true);
    assert.deepEqual(codexKey.missing, []);

    const openaiKey = detectCodex(baseEnv({ PATH: dir, OPENAI_API_KEY: 'k' }));
    assert.equal(openaiKey.available, true);
    assert.deepEqual(openaiKey.missing, []);

    const noKey = detectCodex(baseEnv({ PATH: dir }));
    assert.equal(noKey.available, false);
    assert.deepEqual(noKey.missing, ['CODEX_API_KEY']);

    const noBin = detectCodex(baseEnv({ PATH: join(dir, 'nope'), CODEX_API_KEY: 'k' }));
    assert.equal(noBin.installed, false);
    assert.ok(noBin.missing.includes('codex'));
    assert.match(noBin.hint ?? '', /@openai\/codex/);
  });

  it('cursor: finds `agent` or `cursor-agent` and requires CURSOR_API_KEY', () => {
    const dirAgent = newTempDir('detect-cursor-agent');
    makeStub(dirAgent, 'agent', { version: 'agent 2026.1' });
    const ready = detectCursor(baseEnv({ PATH: dirAgent, CURSOR_API_KEY: 'k' }));
    assert.equal(ready.available, true);
    assert.equal(ready.installed, true);
    assert.deepEqual(ready.missing, []);
    assert.match(ready.version ?? '', /agent 2026\.1/);

    const dirLegacy = newTempDir('detect-cursor-legacy');
    makeStub(dirLegacy, 'cursor-agent', { version: 'cursor-agent 0.9' });
    const legacy = detectCursor(baseEnv({ PATH: dirLegacy, CURSOR_API_KEY: 'k' }));
    assert.equal(legacy.available, true);
    assert.match(legacy.version ?? '', /cursor-agent 0\.9/);

    const noKey = detectCursor(baseEnv({ PATH: dirLegacy }));
    assert.equal(noKey.available, false);
    assert.deepEqual(noKey.missing, ['CURSOR_API_KEY']);

    const none = detectCursor(baseEnv({ PATH: join(dirLegacy, 'nope'), CURSOR_API_KEY: 'k' }));
    assert.equal(none.installed, false);
    assert.equal(none.available, false);
    assert.ok(none.missing.includes('agent'));
    assert.match(none.hint ?? '', /cursor\.com\/install/);
  });

  it('opencode: installed + any provider key -> available', () => {
    const dir = newTempDir('detect-opencode');
    makeStub(dir, 'opencode', { version: 'opencode 2.1.0' });

    const ready = detectOpencode(baseEnv({ PATH: dir, OPENROUTER_API_KEY: 'k' }));
    assert.equal(ready.available, true);
    assert.equal(ready.installed, true);
    assert.deepEqual(ready.missing, []);
    assert.match(ready.version ?? '', /opencode 2\.1\.0/);

    const noKey = detectOpencode(baseEnv({ PATH: dir }));
    assert.equal(noKey.available, false);
    assert.deepEqual(noKey.missing, ['OPENCODE_API_KEY']);
    assert.match(noKey.hint ?? '', /provider key/);

    const noBin = detectOpencode(baseEnv({ PATH: join(dir, 'nope'), ANTHROPIC_API_KEY: 'k' }));
    assert.equal(noBin.installed, false);
    assert.ok(noBin.missing.includes('opencode'));
    assert.match(noBin.hint ?? '', /@opencode\/cli/);
  });

  it('adapter.detect() reads the live process environment', async () => {
    const dir = newTempDir('detect-live');
    makeStub(dir, 'claude', { version: 'claude live' });
    const savedPath = process.env.PATH;
    const savedKey = process.env.ANTHROPIC_API_KEY;
    try {
      process.env.PATH = `${dir}:${savedPath ?? ''}`;
      process.env.ANTHROPIC_API_KEY = 'live-key';
      const live = await claudeCode.detect();
      assert.equal(live.available, true);
      delete process.env.ANTHROPIC_API_KEY;
      const noKey = await claudeCode.detect();
      assert.equal(noKey.available, false);
    } finally {
      process.env.PATH = savedPath;
      if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = savedKey;
    }

    const sim = await scripted.detect();
    assert.equal(sim.available, true);
    const cur = await cursor.detect();
    assert.equal(typeof cur.available, 'boolean');
    const oc = await opencode.detect();
    assert.equal(typeof oc.installed, 'boolean');
  });
});

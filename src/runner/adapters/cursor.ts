/**
 * Cursor CLI adapter.
 *
 * Runs: agent -p <prompt> --output-format json --force --trust --workspace .
 *       [--model M]
 * The current executable is `agent`; `cursor-agent` is a backward-compatible
 * alias and is used when `agent` is not on PATH.
 * Project skills live in .cursor/skills/<name>/SKILL.md inside the workspace.
 *
 * The Cursor CLI JSON result reports type, subtype, is_error, duration_ms,
 * duration_api_ms, result, session_id and request_id. Token usage and cost are
 * not documented; if a `usage` object is present it is used, otherwise tokens
 * stay 0 and the log says so.
 */
import type {
  AdapterAvailability,
  AdapterOptions,
  AgentAdapter,
  ExecResult,
  InstalledSkill,
  RunResult,
  Sandbox,
  Task,
} from '../../core/types.js';
import { missingEnv, pickEnv } from '../../core/env.js';
import {
  asRecord,
  buildCommand,
  clampLog,
  customModel,
  errorMessage,
  failureResult,
  findBinary,
  findLastJsonObject,
  firstString,
  metricsLine,
  nonNegNumber,
  probeVersion,
  roundTo,
  tail,
} from './util.js';

const BINARIES = ['agent', 'cursor-agent'] as const;
const REQUIRED_ENV = ['CURSOR_API_KEY'] as const;
const INSTALL_HINT = 'curl https://cursor.com/install -fsS | bash';

/** Resolve the CLI binary on PATH: `agent` first, then `cursor-agent`. */
export function findCursorBinary(env: NodeJS.ProcessEnv = process.env): string | null {
  for (const name of BINARIES) {
    const found = findBinary(name, env);
    if (found) return found;
  }
  return null;
}

/** Availability check with an injectable env for tests. */
export function detectCursor(env: NodeJS.ProcessEnv = process.env): AdapterAvailability {
  const bin = findCursorBinary(env);
  const installed = bin !== null;
  const envMissing = missingEnv(env, REQUIRED_ENV);
  const missing = [...(installed ? [] : ['agent']), ...envMissing];
  const hints: string[] = [];
  if (!installed) hints.push(`Install the Cursor CLI: ${INSTALL_HINT}`);
  if (envMissing.length > 0) hints.push('Set CURSOR_API_KEY');
  const version = installed && bin ? probeVersion(bin) : undefined;
  return {
    available: installed && envMissing.length === 0,
    installed,
    ...(version ? { version } : {}),
    missing,
    ...(hints.length > 0 ? { hint: `${hints.join('. ')}.` } : {}),
  };
}

/** Build the argument list (exported for tests). */
export function cursorArgs(options: Pick<AdapterOptions, 'prompt' | 'model'>): string[] {
  const args = ['-p', options.prompt, '--output-format', 'json', '--force', '--trust', '--workspace', '.'];
  const model = customModel(options.model);
  if (model) args.push('--model', model);
  return args;
}

/** Parse the single JSON object printed by `agent -p ... --output-format json`. */
export function parseCursorOutput(exec: ExecResult, model?: string | null): RunResult {
  const parsed = findLastJsonObject(exec.stdout);
  const stderr = tail(exec.stderr);

  if (!parsed) {
    const reason = exec.timedOut
      ? 'Cursor CLI timed out before returning a result.'
      : `Cursor CLI did not return JSON (exit code ${exec.exitCode}).`;
    return failureResult(reason, {
      timedOut: exec.timedOut,
      log: clampLog([
        metricsLine('cursor', { tokens_in: 0, tokens_out: 0, steps: 0, exit: exec.exitCode, timed_out: exec.timedOut }),
        tail(exec.stdout, 2500),
        stderr ? `[stderr] ${stderr}` : '',
      ]),
    });
  }

  // Token fields are not documented for the Cursor CLI. Read them when present.
  const usage = asRecord(parsed.usage) ?? asRecord(parsed.usage_stats) ?? {};
  const cache = asRecord(usage.cache) ?? {};
  const tokensIn =
    nonNegNumber(usage.input_tokens ?? usage.inputTokens) +
    nonNegNumber(usage.cache_read_input_tokens ?? usage.cacheReadInputTokens ?? cache.read);
  const tokensOut = nonNegNumber(usage.output_tokens ?? usage.outputTokens);
  const tokensReported = tokensIn > 0 || tokensOut > 0;

  const durationMs = nonNegNumber(parsed.duration_ms ?? parsed.durationMs);
  const seconds = durationMs > 0 ? roundTo(durationMs / 1000, 3) : 0;
  const rawTurns = parsed.num_turns ?? parsed.numTurns;
  const steps = typeof rawTurns === 'number' && Number.isFinite(rawTurns) && rawTurns > 0 ? Math.round(rawTurns) : 1;
  const costRaw = parsed.total_cost_usd ?? parsed.cost_usd ?? parsed.costUsd;
  const costUsd = typeof costRaw === 'number' && Number.isFinite(costRaw) && costRaw >= 0 ? costRaw : undefined;
  const isError = parsed.is_error === true;
  const subtype = firstString(parsed.subtype);
  const resultText = typeof parsed.result === 'string' ? parsed.result.trim() : '';

  const problems: string[] = [];
  if (exec.timedOut) problems.push('timed out');
  if (exec.exitCode !== 0) problems.push(`exited with code ${exec.exitCode}`);
  if (isError) problems.push(subtype && subtype !== 'success' ? `reported ${subtype}` : 'reported an error');

  const log = clampLog([
    metricsLine('cursor', {
      model: model ?? 'default',
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      steps,
      duration_ms: durationMs || undefined,
      cost_usd: costUsd !== undefined ? costUsd.toFixed(4) : undefined,
      exit: exec.exitCode,
      timed_out: exec.timedOut,
    }),
    tokensReported ? '' : '[cursor] Token usage is not reported by the Cursor CLI; tokens are recorded as 0.',
    resultText,
    isError && subtype ? `[result] subtype=${subtype}` : '',
    stderr ? `[stderr] ${stderr}` : '',
  ]);

  return {
    success: problems.length === 0,
    tokensIn,
    tokensOut,
    steps,
    seconds,
    log,
    ...(costUsd !== undefined ? { costUsd } : {}),
    ...(model ? { model } : {}),
    timedOut: exec.timedOut,
    ...(problems.length > 0 ? { error: `Cursor CLI ${problems.join(', ')}.` } : {}),
  };
}

async function runCursor(
  _task: Task,
  _skill: InstalledSkill | null,
  sandbox: Sandbox,
  options: AdapterOptions,
): Promise<RunResult> {
  const bin = findCursorBinary(options.env);
  if (!bin) {
    return failureResult(
      'Cursor CLI is not installed on PATH (looked for "agent" and "cursor-agent").',
      { log: `[cursor] Install the Cursor CLI: ${INSTALL_HINT}` },
    );
  }
  const model = customModel(options.model);
  const command = buildCommand(bin, cursorArgs(options));
  const env = pickEnv(options.env, REQUIRED_ENV);
  const timeoutMs = (Math.max(1, options.limits.seconds) + 5) * 1000;

  let exec: ExecResult;
  try {
    exec = await sandbox.exec(command, { cwd: '.', env, timeoutMs });
  } catch (err) {
    return failureResult(`Could not start Cursor CLI: ${errorMessage(err)}`);
  }
  return parseCursorOutput(exec, model);
}

export const cursor: AgentAdapter = {
  name: 'cursor',
  label: 'Cursor CLI',
  skillDir: '.cursor/skills',
  defaultModel: 'default',
  requiredEnv: [...REQUIRED_ENV],
  simulated: false,
  async detect(): Promise<AdapterAvailability> {
    return detectCursor(process.env);
  },
  run: runCursor,
};

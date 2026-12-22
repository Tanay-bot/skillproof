/**
 * Claude Code adapter.
 *
 * Runs: claude -p <prompt> --output-format json --permission-mode bypassPermissions
 *       --max-turns N [--model M]
 * Project skills live in .claude/skills/<name>/SKILL.md inside the workspace.
 * JSON result fields: usage.{input_tokens, output_tokens, cache_*}, num_turns,
 * total_cost_usd, is_error, subtype, result.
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
  tail,
} from './util.js';

const BIN = 'claude';
const REQUIRED_ENV = ['ANTHROPIC_API_KEY'] as const;
const INSTALL_HINT = 'npm install -g @anthropic-ai/claude-code';

/** Availability check, separated from process.env so tests can pass a fake env. */
export function detectClaudeCode(env: NodeJS.ProcessEnv = process.env): AdapterAvailability {
  const bin = findBinary(BIN, env);
  const installed = bin !== null;
  const envMissing = missingEnv(env, REQUIRED_ENV);
  const missing = [...(installed ? [] : [BIN]), ...envMissing];
  const hints: string[] = [];
  if (!installed) hints.push(`Install Claude Code: ${INSTALL_HINT}`);
  if (envMissing.length > 0) hints.push(`Set ANTHROPIC_API_KEY (create one at https://console.anthropic.com/)`);
  const version = installed && bin ? probeVersion(bin) : undefined;
  return {
    available: installed && envMissing.length === 0,
    installed,
    ...(version ? { version } : {}),
    missing,
    ...(hints.length > 0 ? { hint: `${hints.join('. ')}.` } : {}),
  };
}

/** Parse the JSON printed by `claude -p ... --output-format json`. */
export function parseClaudeCodeOutput(exec: ExecResult, model?: string | null): RunResult {
  const parsed = findLastJsonObject(exec.stdout);
  const stderr = tail(exec.stderr);

  if (!parsed) {
    const reason = exec.timedOut
      ? 'Claude Code timed out before returning a result.'
      : `Claude Code did not return JSON (exit code ${exec.exitCode}).`;
    const log = clampLog([
      metricsLine('claude-code', { tokens_in: 0, tokens_out: 0, steps: 0, exit: exec.exitCode, timed_out: exec.timedOut }),
      tail(exec.stdout, 2500),
      stderr ? `[stderr] ${stderr}` : '',
    ]);
    return failureResult(reason, { timedOut: exec.timedOut, log });
  }

  const usage = asRecord(parsed.usage) ?? {};
  const cacheRead = nonNegNumber(usage.cache_read_input_tokens);
  const cacheWrite = nonNegNumber(usage.cache_creation_input_tokens);
  const tokensIn = nonNegNumber(usage.input_tokens) + cacheRead + cacheWrite;
  const tokensOut = nonNegNumber(usage.output_tokens);
  const rawTurns = parsed.num_turns;
  const steps = typeof rawTurns === 'number' && Number.isFinite(rawTurns) && rawTurns > 0 ? Math.round(rawTurns) : 1;
  const costUsd =
    typeof parsed.total_cost_usd === 'number' && Number.isFinite(parsed.total_cost_usd) && parsed.total_cost_usd >= 0
      ? parsed.total_cost_usd
      : undefined;
  const isError = parsed.is_error === true;
  const subtype = firstString(parsed.subtype);
  const resultText = typeof parsed.result === 'string' ? parsed.result.trim() : '';

  const problems: string[] = [];
  if (exec.timedOut) problems.push('timed out');
  if (exec.exitCode !== 0) problems.push(`exited with code ${exec.exitCode}`);
  if (isError) problems.push(subtype && subtype !== 'success' ? `reported ${subtype}` : 'reported an error');

  const log = clampLog([
    metricsLine('claude-code', {
      model: model ?? 'default',
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      steps,
      cost_usd: costUsd !== undefined ? costUsd.toFixed(4) : undefined,
      exit: exec.exitCode,
      timed_out: exec.timedOut,
    }),
    cacheRead > 0 || cacheWrite > 0
      ? metricsLine('claude-code', { cache_read: cacheRead, cache_creation: cacheWrite })
      : '',
    resultText,
    isError && subtype ? `[result] subtype=${subtype}` : '',
    stderr ? `[stderr] ${stderr}` : '',
  ]);

  return {
    success: problems.length === 0,
    tokensIn,
    tokensOut,
    steps,
    seconds: 0,
    log,
    ...(costUsd !== undefined ? { costUsd } : {}),
    ...(model ? { model } : {}),
    timedOut: exec.timedOut,
    ...(problems.length > 0 ? { error: `Claude Code ${problems.join(', ')}.` } : {}),
  };
}

/** Build the argument list (exported for tests). */
export function claudeCodeArgs(options: Pick<AdapterOptions, 'prompt' | 'model' | 'limits'>): string[] {
  const args = [
    '-p',
    options.prompt,
    '--output-format',
    'json',
    '--permission-mode',
    'bypassPermissions',
    '--max-turns',
    String(Math.max(1, Math.round(options.limits.steps))),
  ];
  const model = customModel(options.model);
  if (model) args.push('--model', model);
  return args;
}

async function runClaudeCode(
  _task: Task,
  _skill: InstalledSkill | null,
  sandbox: Sandbox,
  options: AdapterOptions,
): Promise<RunResult> {
  const model = customModel(options.model);
  const command = buildCommand(BIN, claudeCodeArgs(options));
  const env = pickEnv(options.env, REQUIRED_ENV);
  const timeoutMs = (Math.max(1, options.limits.seconds) + 5) * 1000;

  let exec: ExecResult;
  try {
    exec = await sandbox.exec(command, { cwd: '.', env, timeoutMs });
  } catch (err) {
    return failureResult(`Could not start Claude Code: ${errorMessage(err)}`);
  }
  return parseClaudeCodeOutput(exec, model);
}

export const claudeCode: AgentAdapter = {
  name: 'claude-code',
  label: 'Claude Code',
  skillDir: '.claude/skills',
  defaultModel: 'default',
  requiredEnv: [...REQUIRED_ENV],
  simulated: false,
  async detect(): Promise<AdapterAvailability> {
    return detectClaudeCode(process.env);
  },
  run: runClaudeCode,
};

/**
 * OpenCode CLI adapter (V2).
 *
 * Runs: opencode run <prompt> --standalone --dir . --auto --format json
 *       [--model provider/model]
 * Project skills live in .opencode/skills/<name>/SKILL.md inside the workspace.
 * `--format json` emits NDJSON events; model steps end with a `step_finish`
 * event carrying part.tokens.{input, output, reasoning, cache.read, cache.write}
 * and part.cost.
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
import { PROVIDER_ENV_KEYS, pickEnv } from '../../core/env.js';
import {
  asRecord,
  buildCommand,
  clampLog,
  customModel,
  errorMessage,
  failureResult,
  findBinary,
  firstString,
  metricsLine,
  nonNegNumber,
  parseNdjson,
  probeVersion,
  tail,
} from './util.js';

const BIN = 'opencode';
const INSTALL_HINT = 'npm install -g @opencode/cli';
const KEY_HINT = 'set a provider key: OPENCODE_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY or OPENROUTER_API_KEY';

/** Availability check with an injectable env for tests. */
export function detectOpencode(env: NodeJS.ProcessEnv = process.env): AdapterAvailability {
  const bin = findBinary(BIN, env);
  const installed = bin !== null;
  const hasProviderKey = PROVIDER_ENV_KEYS.some((key) => {
    const v = env[key];
    return typeof v === 'string' && v.trim().length > 0;
  });
  const missing = [...(installed ? [] : [BIN]), ...(hasProviderKey ? [] : ['OPENCODE_API_KEY'])];
  const hints: string[] = [];
  if (!installed) hints.push(`Install OpenCode: ${INSTALL_HINT}`);
  if (!hasProviderKey) hints.push(`Set a provider key such as OPENCODE_API_KEY, ANTHROPIC_API_KEY or OPENAI_API_KEY`);
  const version = installed && bin ? probeVersion(bin) : undefined;
  return {
    available: installed && hasProviderKey,
    installed,
    ...(version ? { version } : {}),
    missing,
    ...(hints.length > 0 ? { hint: `${hints.join('. ')}.` } : {}),
  };
}

/** Build the argument list (exported for tests). */
export function opencodeArgs(options: Pick<AdapterOptions, 'prompt' | 'model'>): string[] {
  const args = ['run', options.prompt, '--standalone', '--dir', '.', '--auto', '--format', 'json'];
  const model = customModel(options.model);
  if (model) args.push('--model', model);
  return args;
}

/** Parse the NDJSON event stream printed by `opencode run ... --format json`. */
export function parseOpencodeOutput(exec: ExecResult, model?: string | null): RunResult {
  const { events, noise } = parseNdjson(exec.stdout);
  let tokensIn = 0;
  let tokensOut = 0;
  let steps = 0;
  let costUsd = 0;
  let costReported = false;
  const textParts: string[] = [];
  const errors: string[] = [];

  for (const ev of events) {
    const type = typeof ev.type === 'string' ? ev.type : '';
    const part = asRecord(ev.part) ?? asRecord(ev.properties) ?? ev;
    if (type === 'step_finish') {
      steps++;
      const tokens = asRecord(part.tokens) ?? asRecord(ev.tokens) ?? {};
      const cache = asRecord(tokens.cache) ?? {};
      tokensIn +=
        nonNegNumber(tokens.input) +
        nonNegNumber(tokens.cache_read ?? cache.read) +
        nonNegNumber(tokens.cache_write ?? cache.write);
      tokensOut += nonNegNumber(tokens.output) + nonNegNumber(tokens.reasoning);
      const cost = part.cost ?? ev.cost;
      if (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0) {
        costUsd += cost;
        costReported = true;
      }
    } else if (type === 'text') {
      const text = firstString(part.text, ev.text);
      if (text) textParts.push(text.trim());
    } else if (type === 'tool_use') {
      const tool = firstString(part.tool, part.name, ev.tool);
      if (tool) textParts.push(`[tool] ${tool}`);
    } else if (type === 'error' || type === 'retry') {
      const errObj = asRecord(ev.error);
      const msg = firstString(errObj?.data && asRecord(errObj.data)?.message, errObj?.message, part.message, ev.message, 'OpenCode reported an error');
      if (msg) errors.push(msg.trim());
      if (type === 'retry') errors.pop();
    }
  }

  if (events.length === 0) {
    const reason = exec.timedOut
      ? 'OpenCode timed out before returning output.'
      : `OpenCode did not return JSON events (exit code ${exec.exitCode}).`;
    return failureResult(reason, {
      timedOut: exec.timedOut,
      log: clampLog([
        metricsLine('opencode', { tokens_in: 0, tokens_out: 0, steps: 0, exit: exec.exitCode, timed_out: exec.timedOut }),
        tail(exec.stderr) ? `[stderr] ${tail(exec.stderr)}` : '',
        tail(exec.stdout, 2500),
      ]),
    });
  }
  if (steps === 0 && textParts.length > 0) steps = 1;

  const problems: string[] = [];
  if (exec.timedOut) problems.push('timed out');
  if (exec.exitCode !== 0) problems.push(`exited with code ${exec.exitCode}`);
  if (errors.length > 0) problems.push(errors[0] ?? 'reported an error');

  const log = clampLog([
    metricsLine('opencode', {
      model: model ?? 'default',
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      steps,
      cost_usd: costReported ? costUsd.toFixed(4) : undefined,
      exit: exec.exitCode,
      timed_out: exec.timedOut,
    }),
    ...textParts,
    ...errors.map((e) => `[error] ${e}`),
    noise.length > 0 ? `[noise] ${noise.slice(-5).join(' | ')}` : '',
    tail(exec.stderr) ? `[stderr] ${tail(exec.stderr)}` : '',
  ]);

  return {
    success: problems.length === 0,
    tokensIn,
    tokensOut,
    steps,
    seconds: 0,
    log,
    ...(costReported ? { costUsd } : {}),
    ...(model ? { model } : {}),
    timedOut: exec.timedOut,
    ...(problems.length > 0 ? { error: `OpenCode ${problems.join('; ')}.` } : {}),
  };
}

async function runOpencode(
  _task: Task,
  _skill: InstalledSkill | null,
  sandbox: Sandbox,
  options: AdapterOptions,
): Promise<RunResult> {
  const model = customModel(options.model);
  const command = buildCommand(BIN, opencodeArgs(options));
  const env = pickEnv(options.env, PROVIDER_ENV_KEYS);
  const timeoutMs = (Math.max(1, options.limits.seconds) + 5) * 1000;

  let exec: ExecResult;
  try {
    exec = await sandbox.exec(command, { cwd: '.', env, timeoutMs });
  } catch (err) {
    return failureResult(`Could not start OpenCode: ${errorMessage(err)}`);
  }
  return parseOpencodeOutput(exec, model);
}

export const opencode: AgentAdapter = {
  name: 'opencode',
  label: 'OpenCode',
  skillDir: '.opencode/skills',
  defaultModel: 'default',
  requiredEnv: [],
  simulated: false,
  async detect(): Promise<AdapterAvailability> {
    return detectOpencode(process.env);
  },
  run: runOpencode,
};

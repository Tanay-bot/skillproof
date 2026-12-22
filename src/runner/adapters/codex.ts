/**
 * OpenAI Codex CLI adapter.
 *
 * Runs: codex exec <prompt> --json --cd . --skip-git-repo-check
 *       --sandbox workspace-write --ask-for-approval never [--model M]
 * Project skills live in .agents/skills/<name>/SKILL.md inside the workspace.
 * `--json` emits NDJSON: turn.completed.usage.{input_tokens, cached_input_tokens,
 * output_tokens, reasoning_output_tokens}, item.completed events, turn.failed.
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
import { pickEnv } from '../../core/env.js';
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

const BIN = 'codex';
const ENV_KEYS = ['CODEX_API_KEY', 'OPENAI_API_KEY'] as const;
const INSTALL_HINT = 'npm install -g @openai/codex';

/** Item types that represent agentic work (tool use), counted as steps. */
const AGENTIC_ITEM_TYPES = new Set([
  'command_execution',
  'file_change',
  'mcp_tool_call',
  'web_search',
  'image_generation',
  'computer_use',
  'collab_tool_call',
  'dynamic_tool_call',
  'local_shell_call',
  'custom_tool_call',
]);

function isAgenticItemType(type: string): boolean {
  if (AGENTIC_ITEM_TYPES.has(type)) return true;
  return /_(execution|change|call|search)$/.test(type);
}

/** Availability check with an injectable env for tests. */
export function detectCodex(env: NodeJS.ProcessEnv = process.env): AdapterAvailability {
  const bin = findBinary(BIN, env);
  const installed = bin !== null;
  const hasKey =
    (typeof env.CODEX_API_KEY === 'string' && env.CODEX_API_KEY.trim().length > 0) ||
    (typeof env.OPENAI_API_KEY === 'string' && env.OPENAI_API_KEY.trim().length > 0);
  const envMissing = hasKey ? [] : ['CODEX_API_KEY'];
  const missing = [...(installed ? [] : [BIN]), ...envMissing];
  const hints: string[] = [];
  if (!installed) hints.push(`Install Codex: ${INSTALL_HINT}`);
  if (envMissing.length > 0) hints.push(`Set CODEX_API_KEY (or OPENAI_API_KEY)`);
  const version = installed && bin ? probeVersion(bin) : undefined;
  return {
    available: installed && hasKey,
    installed,
    ...(version ? { version } : {}),
    missing,
    ...(hints.length > 0 ? { hint: `${hints.join('. ')}.` } : {}),
  };
}

/** Build the argument list (exported for tests). */
export function codexArgs(options: Pick<AdapterOptions, 'prompt' | 'model'>): string[] {
  const args = [
    'exec',
    options.prompt,
    '--json',
    '--cd',
    '.',
    '--skip-git-repo-check',
    '--sandbox',
    'workspace-write',
    '--ask-for-approval',
    'never',
  ];
  const model = customModel(options.model);
  if (model) args.push('--model', model);
  return args;
}

/** Parse the NDJSON stream printed by `codex exec ... --json`. */
export function parseCodexOutput(exec: ExecResult, model?: string | null): RunResult {
  const { events, noise } = parseNdjson(exec.stdout);
  let tokensIn = 0;
  let tokensOut = 0;
  let cachedTokens = 0;
  let reasoningTokens = 0;
  let completedTurns = 0;
  let steps = 0;
  const messages: string[] = [];
  const errors: string[] = [];
  let sawAgentMessage = false;

  for (const ev of events) {
    const type = typeof ev.type === 'string' ? ev.type : '';
    if (type === 'turn.completed') {
      const usage = asRecord(ev.usage) ?? {};
      tokensIn += nonNegNumber(usage.input_tokens);
      tokensOut += nonNegNumber(usage.output_tokens);
      cachedTokens += nonNegNumber(usage.cached_input_tokens);
      reasoningTokens += nonNegNumber(usage.reasoning_output_tokens);
      completedTurns++;
    } else if (type === 'item.completed') {
      const item = asRecord(ev.item) ?? {};
      const itemType = typeof item.type === 'string' ? item.type : '';
      if (isAgenticItemType(itemType)) steps++;
      if (itemType === 'agent_message') {
        const text = firstString(item.text, item.content);
        if (text) {
          messages.push(text.trim());
          sawAgentMessage = true;
        }
      } else if (itemType === 'error') {
        const msg = firstString(item.message, item.text);
        if (msg) errors.push(msg.trim());
      }
    } else if (type === 'turn.failed' || type === 'error') {
      const errObj = asRecord(ev.error);
      const msg = firstString(errObj?.message, ev.message, 'Codex reported an error');
      if (msg) errors.push(msg.trim());
    }
  }

  if (steps === 0 && completedTurns > 0) steps = completedTurns;
  if (steps === 0 && (sawAgentMessage || tokensIn > 0 || tokensOut > 0)) steps = 1;

  const parsedAnything = events.length > 0;
  if (!parsedAnything) {
    const reason = exec.timedOut
      ? 'Codex timed out before returning output.'
      : `Codex did not return JSON events (exit code ${exec.exitCode}).`;
    const log = clampLog([
      metricsLine('codex', { tokens_in: 0, tokens_out: 0, steps: 0, exit: exec.exitCode, timed_out: exec.timedOut }),
      tail(exec.stderr) ? `[stderr] ${tail(exec.stderr)}` : '',
      tail(exec.stdout, 2500),
    ]);
    return failureResult(reason, { timedOut: exec.timedOut, log });
  }

  const problems: string[] = [];
  if (exec.timedOut) problems.push('timed out');
  if (exec.exitCode !== 0) problems.push(`exited with code ${exec.exitCode}`);
  if (errors.length > 0) problems.push(errors[0] ?? 'reported an error');

  const log = clampLog([
    metricsLine('codex', {
      model: model ?? 'default',
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      cached_tokens: cachedTokens || undefined,
      reasoning_tokens: reasoningTokens || undefined,
      steps,
      turns: completedTurns,
      exit: exec.exitCode,
      timed_out: exec.timedOut,
    }),
    ...messages,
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
    ...(model ? { model } : {}),
    timedOut: exec.timedOut,
    ...(problems.length > 0 ? { error: `Codex ${problems.join('; ')}.` } : {}),
  };
}

async function runCodex(
  _task: Task,
  _skill: InstalledSkill | null,
  sandbox: Sandbox,
  options: AdapterOptions,
): Promise<RunResult> {
  const model = customModel(options.model);
  const command = buildCommand(BIN, codexArgs(options));
  const env = pickEnv(options.env, ENV_KEYS);
  const timeoutMs = (Math.max(1, options.limits.seconds) + 5) * 1000;

  let exec: ExecResult;
  try {
    exec = await sandbox.exec(command, { cwd: '.', env, timeoutMs });
  } catch (err) {
    return failureResult(`Could not start Codex: ${errorMessage(err)}`);
  }
  return parseCodexOutput(exec, model);
}

export const codex: AgentAdapter = {
  name: 'codex',
  label: 'OpenAI Codex',
  skillDir: '.agents/skills',
  defaultModel: 'default',
  requiredEnv: ['CODEX_API_KEY'],
  simulated: false,
  async detect(): Promise<AdapterAvailability> {
    return detectCodex(process.env);
  },
  run: runCodex,
};

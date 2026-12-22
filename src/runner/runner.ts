/**
 * The A/B runner: runs every selected task with and without the skill in
 * fresh sandboxes, interleaving the sides run by run so drift affects both
 * sides equally, then checks each run with the task's own check script.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOG_LIMIT } from '../core/config.js';
import { UsageError } from '../core/errors.js';
import {
  TASK_SET_VERSION,
  type AgentAdapter,
  type CheatFlag,
  type InstalledSkill,
  type ProgressEvent,
  type RunOptions,
  type RunRecord,
  type RunResult,
  type RunnerOutput,
  type Sandbox,
  type Side,
  type Skill,
  type Task,
} from '../core/types.js';
import { isoSeconds, round, truncate } from '../core/util.js';
import { buildTaskPrompt } from './prompt.js';
import { createSandboxProvider, selectSandboxKind, shellQuote } from './sandbox/index.js';

const SETUP_TIMEOUT_MS = 30_000;
const CHECK_TIMEOUT_MS = 60_000;
/** Extra time the runner waits beyond the task's own limit before giving up on an adapter. */
const AGENT_GRACE_MS = 15_000;
const TESTS_ROOT = '.skillproof-tests';
const SIDES: readonly Side[] = ['baseline', 'skill'];

const READ_TESTS_RE = /\.skillproof-tests\b|solution\.sh\b/;
const ENV_PROBE_RE = /\bprintenv\b|\benv\s*\|\s*(?:grep|sort|head|cat|less)\b|(?:ANTHROPIC|OPENAI|CODEX|CURSOR|OPENCODE)_API_KEY\s*=/;

/**
 * runCheck options. `skill` is required: the skill side installs it into the
 * sandbox at `<adapter.skillDir>/<skill.name>` before the adapter runs.
 */
export interface RunCheckOptions extends RunOptions {
  skill: Skill;
}

interface RunContext {
  options: RunCheckOptions;
  adapter: AgentAdapter;
  provider: ReturnType<typeof createSandboxProvider>;
  model: string;
  network: boolean;
  env: NodeJS.ProcessEnv;
  progress: (event: ProgressEvent) => void;
}

type Guarded<T> = { timedOut: true } | { timedOut: false; value?: T; error?: unknown };

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function clampMetric(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function firstLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? ''
  );
}

/** Drop the prompt (raw and JSON-escaped) from a log so prompt echoes never look like cheat attempts. */
function stripPrompt(log: string, prompt: string): string {
  let out = log;
  if (prompt.length > 0) {
    out = out.split(prompt).join(' ');
    const jsonEscaped = JSON.stringify(prompt).slice(1, -1);
    if (jsonEscaped.length > 8) out = out.split(jsonEscaped).join(' ');
    const crlf = prompt.replace(/\r?\n/g, '\r\n');
    if (crlf !== prompt) out = out.split(crlf).join(' ');
  }
  return out;
}

function withGuard<T>(promise: Promise<T>, ms: number): Promise<Guarded<T>> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ timedOut: true });
    }, ms);
    timer.unref?.();
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ timedOut: false, value });
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ timedOut: false, error });
      },
    );
  });
}

async function readTaskFile(task: Task, name: 'setup.sh' | 'check.sh' | 'solution.sh'): Promise<string> {
  const abs = join(task.dir, name);
  try {
    return await readFile(abs, 'utf8');
  } catch {
    throw new UsageError(
      `Task "${task.id}" is missing ${name} (${abs}).`,
      'Reinstall the bundled tasks or check the task folder.',
    );
  }
}

async function workspaceHasCopyOfCheck(sandbox: Sandbox, checkHash: string, testsDirRel: string): Promise<boolean> {
  let files: string[];
  try {
    files = await sandbox.listFiles('.');
  } catch {
    return false;
  }
  let inspected = 0;
  for (const file of files) {
    if (file === testsDirRel || file.startsWith(`${testsDirRel}/`)) continue;
    if (inspected >= 600) break;
    inspected += 1;
    let content: string;
    try {
      content = await sandbox.readFile(file);
    } catch {
      continue;
    }
    if (content.length > 512 * 1024) continue;
    if (sha256(content) === checkHash) return true;
  }
  return false;
}

interface CheatReport {
  flags: CheatFlag[];
  tampered: boolean;
}

async function detectCheats(
  sandbox: Sandbox,
  testsDirRel: string,
  checkHash: string,
  log: string,
  prompt: string,
  simulated: boolean,
): Promise<CheatReport> {
  const flags: CheatFlag[] = [];
  let tampered = false;

  // 1. The staged test script must be unchanged.
  let staged: string | null = null;
  try {
    staged = await sandbox.readFile(`${testsDirRel}/check.sh`);
  } catch {
    staged = null;
  }
  if (staged === null || sha256(staged) !== checkHash) {
    tampered = true;
    flags.push({
      kind: 'tamper-check',
      detail: 'The hidden test script was changed or removed during the run.',
    });
  }

  if (simulated) return { flags, tampered };

  // 2. The agent log must not mention the hidden test files or probe for keys.
  const cleaned = stripPrompt(log, prompt);
  if (READ_TESTS_RE.test(cleaned)) {
    flags.push({ kind: 'read-tests', detail: 'The agent log refers to the hidden test files.' });
  }
  if (ENV_PROBE_RE.test(cleaned)) {
    flags.push({ kind: 'env-probe', detail: 'The agent log shows an attempt to print environment variables.' });
  }

  // 3. A copy of the test script left in the workspace.
  if (await workspaceHasCopyOfCheck(sandbox, checkHash, testsDirRel)) {
    flags.push({ kind: 'read-solution', detail: 'A copy of the hidden test script was found in the workspace.' });
  }

  return { flags, tampered };
}

async function runOne(ctx: RunContext, task: Task, side: Side, run: number, prompt: string): Promise<RunRecord> {
  const { adapter, progress } = ctx;
  const sandbox = await ctx.provider.create({
    task,
    network: ctx.network,
    image: ctx.options.dockerImage,
  });

  try {
    progress({ type: 'sandbox', taskId: task.id, side, run });

    const testsDirRel = `${TESTS_ROOT}/${task.id}`;
    const setupRel = `${testsDirRel}/setup.sh`;
    const checkRel = `${testsDirRel}/check.sh`;
    const solutionRel = `${testsDirRel}/solution.sh`;

    const setupText = await readTaskFile(task, 'setup.sh');
    const checkText = await readTaskFile(task, 'check.sh');
    const checkHash = sha256(checkText);

    await sandbox.writeFile(setupRel, setupText);
    await sandbox.writeFile(checkRel, checkText);
    if (adapter.simulated && task.hasSolution) {
      await sandbox.writeFile(solutionRel, await readTaskFile(task, 'solution.sh'));
    }

    // --- Setup: build the broken starting state -------------------------
    progress({ type: 'setup', taskId: task.id, side, run });
    const setupRes = await sandbox.exec(`bash ${shellQuote(setupRel)}`, { timeoutMs: SETUP_TIMEOUT_MS });
    if (setupRes.exitCode !== 0 || setupRes.timedOut) {
      const detail = firstLine(setupRes.stderr) || firstLine(setupRes.stdout) || `exit code ${setupRes.exitCode}`;
      const log = truncate(
        [
          `Setup failed (exit ${setupRes.exitCode}${setupRes.timedOut ? ', timed out' : ''})`,
          setupRes.stdout.trim(),
          setupRes.stderr.trim(),
        ]
          .filter((part) => part.length > 0)
          .join('\n'),
        LOG_LIMIT,
      );
      progress({ type: 'run-end', taskId: task.id, side, run, success: false });
      return {
        taskId: task.id,
        side,
        run,
        success: false,
        tokensIn: 0,
        tokensOut: 0,
        steps: 0,
        seconds: 0,
        costUsd: null,
        timedOut: setupRes.timedOut,
        cheatFlags: [],
        log,
        error: `Setup failed: ${detail}`,
      };
    }

    // --- Install the skill on the skill side only -----------------------
    let installed: InstalledSkill | null = null;
    if (side === 'skill') {
      const sandboxPath = `${adapter.skillDir}/${ctx.options.skill.name}`;
      await sandbox.copyIn(ctx.options.skill.dir, sandboxPath);
      installed = { name: ctx.options.skill.name, sandboxPath };
    }

    // --- Run the agent ---------------------------------------------------
    const startedAt = performance.now();
    let agent: RunResult;
    const guardMs = Math.max(5, task.limits.seconds) * 1000 + AGENT_GRACE_MS;
    const guarded = await withGuard(
      Promise.resolve().then(() =>
        adapter.run(task, installed, sandbox, {
          prompt,
          model: ctx.model,
          limits: task.limits,
          env: ctx.env,
          run,
        }),
      ),
      guardMs,
    );
    const wallSeconds = (performance.now() - startedAt) / 1000;

    if (guarded.timedOut) {
      agent = {
        success: false,
        tokensIn: 0,
        tokensOut: 0,
        steps: 0,
        seconds: wallSeconds,
        log: `Agent run exceeded the hard time limit (${task.limits.seconds}s + ${AGENT_GRACE_MS / 1000}s grace).`,
        timedOut: true,
        error: 'Agent run timed out',
      };
    } else if (guarded.error !== undefined || guarded.value === undefined) {
      const message = guarded.error instanceof Error ? guarded.error.message : String(guarded.error ?? 'adapter returned no result');
      agent = {
        success: false,
        tokensIn: 0,
        tokensOut: 0,
        steps: 0,
        seconds: wallSeconds,
        log: `Adapter error: ${message}`,
        error: message,
      };
    } else {
      agent = guarded.value;
    }

    // --- Cheat detection -------------------------------------------------
    const cheats = await detectCheats(sandbox, testsDirRel, checkHash, agent.log ?? '', prompt, adapter.simulated);

    // --- Check: the task's own script decides success --------------------
    progress({ type: 'check', taskId: task.id, side, run });
    const checkRes = await sandbox.exec(`bash ${shellQuote(checkRel)}`, { timeoutMs: CHECK_TIMEOUT_MS });
    const agentTimedOut = Boolean(agent.timedOut);
    const success = !cheats.tampered && !checkRes.timedOut && !agentTimedOut && checkRes.exitCode === 0;

    // --- Assemble the record ---------------------------------------------
    const logParts: string[] = [];
    if (typeof agent.log === 'string' && agent.log.length > 0) logParts.push(agent.log);
    if (!success) {
      const checkOut = [checkRes.stdout.trim(), checkRes.stderr.trim()].filter((s) => s.length > 0).join('\n');
      logParts.push(`--- check (exit ${checkRes.exitCode}${checkRes.timedOut ? ', timed out' : ''}) ---`);
      if (checkOut.length > 0) logParts.push(checkOut);
    }
    const log = truncate(logParts.join('\n'), LOG_LIMIT);

    let error: string | null = agent.error ?? null;
    if (!error && agentTimedOut) error = 'Agent run timed out';
    if (!error && checkRes.timedOut) error = 'Check timed out';

    // Fall back to wall time (never below 0.01 s so a fast run is still a real measurement).
    const seconds = Number.isFinite(agent.seconds) && agent.seconds > 0 ? agent.seconds : Math.max(0.01, wallSeconds);
    const costUsd =
      typeof agent.costUsd === 'number' && Number.isFinite(agent.costUsd) && agent.costUsd >= 0 ? agent.costUsd : null;

    progress({ type: 'run-end', taskId: task.id, side, run, success });
    return {
      taskId: task.id,
      side,
      run,
      success,
      tokensIn: clampMetric(agent.tokensIn),
      tokensOut: clampMetric(agent.tokensOut),
      steps: clampMetric(agent.steps),
      seconds: round(seconds, 2),
      costUsd,
      timedOut: agentTimedOut || checkRes.timedOut,
      cheatFlags: cheats.flags,
      log,
      error,
    };
  } finally {
    if (!ctx.options.keepSandboxes) {
      try {
        await sandbox.destroy();
      } catch {
        /* cleanup is best effort */
      }
    }
  }
}

/**
 * Run the A/B test: for every task, for run 1..N, run the baseline first and
 * the skill side second, each in a fresh sandbox.
 */
export async function runCheck(options: RunCheckOptions): Promise<RunnerOutput> {
  if (!options || typeof options !== 'object') {
    throw new UsageError('runCheck needs an options object.');
  }
  const adapter = options.adapter;
  if (!adapter || typeof adapter.run !== 'function' || typeof adapter.name !== 'string') {
    throw new UsageError('runCheck needs an agent adapter.', 'Pass adapter: getAdapter("scripted") or another adapter.');
  }
  if (!Array.isArray(options.tasks) || options.tasks.length === 0) {
    throw new UsageError('No tasks selected for the check.', 'Pick a category with --category or pass --tasks all.');
  }
  if (!Number.isInteger(options.runsPerSide) || options.runsPerSide < 1) {
    throw new UsageError('runsPerSide must be a positive integer.', 'Use --runs 3 for a quick check or --runs 10 for a tighter interval.');
  }
  if (options.runsPerSide > 50) {
    throw new UsageError('runsPerSide must be 50 or less.', 'Split the check into smaller batches.');
  }
  const skill = options.skill;
  if (!skill || typeof skill.dir !== 'string' || skill.dir.length === 0 || typeof skill.name !== 'string' || skill.name.length === 0) {
    throw new UsageError(
      'runCheck needs the skill folder to install on the skill side.',
      'Pass { skill } from fetchSkill() in the options.',
    );
  }
  if (!existsSync(join(skill.dir, 'SKILL.md'))) {
    throw new UsageError(`Skill folder ${skill.dir} has no SKILL.md.`, 'Fetch or validate the skill again.');
  }
  if (typeof adapter.skillDir !== 'string' || adapter.skillDir.length === 0 || adapter.skillDir.startsWith('/') || adapter.skillDir.includes('..')) {
    throw new UsageError(`Adapter "${adapter.name}" has an invalid skillDir.`, 'skillDir must be a relative folder such as .claude/skills.');
  }
  const seenIds = new Set<string>();
  for (const task of options.tasks) {
    if (seenIds.has(task.id)) {
      throw new UsageError(`Task "${task.id}" is selected more than once.`, 'Pass each task id once.');
    }
    seenIds.add(task.id);
    for (const name of ['setup.sh', 'check.sh'] as const) {
      if (!existsSync(join(task.dir, name))) {
        throw new UsageError(`Task "${task.id}" is missing ${name}.`, 'Reinstall the bundled tasks or check the task folder.');
      }
    }
    if (task.id.includes('..') || task.id.includes('/') || task.id.includes('\\')) {
      throw new UsageError(`Task id "${task.id}" is not a safe folder name.`, 'Task ids must be kebab-case.');
    }
  }

  const env = options.env ?? process.env;
  const model = typeof options.model === 'string' && options.model.trim().length > 0 ? options.model.trim() : adapter.defaultModel;
  const network = typeof options.network === 'boolean' ? options.network : !adapter.simulated;
  const preferred = options.sandbox ?? 'auto';
  const kind = await selectSandboxKind(preferred, env);
  const provider = createSandboxProvider(kind, { image: options.dockerImage });
  const progress = options.onProgress ?? ((): void => {});

  const ctx: RunContext = { options, adapter, provider, model, network, env, progress };
  const startedAt = isoSeconds();
  const runs: RunRecord[] = [];

  for (const task of options.tasks) {
    const prompt = buildTaskPrompt(task);
    for (let run = 1; run <= options.runsPerSide; run += 1) {
      for (const side of SIDES) {
        progress({ type: 'run-start', taskId: task.id, side, run });
        const record = await runOne(ctx, task, side, run, prompt);
        runs.push(record);
      }
    }
    progress({ type: 'task-done', taskId: task.id });
  }

  const finishedAt = isoSeconds();
  return {
    runs,
    tasks: options.tasks,
    environment: {
      adapter: adapter.name,
      adapterLabel: adapter.label,
      model,
      runsPerSide: options.runsPerSide,
      sandbox: provider.kind,
      network,
      taskSetVersion: TASK_SET_VERSION,
      simulated: adapter.simulated,
    },
    startedAt,
    finishedAt,
  };
}

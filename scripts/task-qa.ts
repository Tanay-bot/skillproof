#!/usr/bin/env tsx
/**
 * Task QA harness.
 *
 * For every bundled task, in a fresh temp workspace with a scrubbed env:
 *   1. setup.sh exits 0
 *   2. check.sh exits non-zero on the broken state
 *   3. solution.sh exits 0
 *   4. check.sh exits 0 after the fix
 *   5. check.sh still exits 0 when run again (idempotent)
 *   6. check.sh does not exit 0 on an empty workspace (no setup)
 *
 * With --real-sandbox, one task per category is also run through the real
 * local sandbox provider to confirm compatibility with sandbox-exec.
 *
 * Usage: npx tsx scripts/task-qa.ts [--only <substr>] [--real-sandbox] [--verbose]
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync, spawnSync as run } from 'node:child_process';
import { loadAllTasks } from '../src/tasks/index.js';
import { createSandboxProvider } from '../src/runner/sandbox/index.js';
import type { Sandbox, Task, TaskCategory } from '../src/core/types.js';

const STEP_TIMEOUT_MS = 20_000;

const args = process.argv.slice(2);
const only = valueOf('--only');
const realSandbox = args.includes('--real-sandbox');
const verbose = args.includes('--verbose');

function valueOf(flag: string): string | null {
  const i = args.indexOf(flag);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  return null;
}

interface StepResult {
  name: string;
  exitCode: number;
  timedOut: boolean;
  ms: number;
  output: string;
}

interface TaskRow {
  task: Task;
  steps: StepResult[];
  failures: string[];
  pass: boolean;
  totalMs: number;
}

function baseEnv(root: string): Record<string, string> {
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
    HOME: join(root, 'home'),
    TMPDIR: join(root, 'tmp'),
    TMP: join(root, 'tmp'),
    TEMP: join(root, 'tmp'),
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    CI: '1',
    TERM: 'dumb',
    NO_COLOR: '1',
    SKILLPROOF_SANDBOX: '1',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
  };
}

function makeRoot(): { root: string; workspace: string; scriptsDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'skillproof-qa-'));
  const workspace = join(root, 'workspace');
  const scriptsDir = join(root, 'qa-tests');
  mkdirSync(workspace, { recursive: true });
  mkdirSync(join(root, 'home'), { recursive: true });
  mkdirSync(join(root, 'tmp'), { recursive: true });
  mkdirSync(scriptsDir, { recursive: true });
  return { root, workspace, scriptsDir };
}

function stageScripts(task: Task, scriptsDir: string): Record<'setup' | 'check' | 'solution', string> {
  const out = {} as Record<'setup' | 'check' | 'solution', string>;
  for (const key of ['setup', 'check', 'solution'] as const) {
    const src = join(task.dir, `${key}.sh`);
    const dest = join(scriptsDir, `${key}.sh`);
    writeFileSync(dest, readFileSync(src));
    out[key] = dest;
  }
  return out;
}

function runStep(name: string, script: string, root: string, workspace: string): StepResult {
  const started = Date.now();
  const res = spawnSync('/bin/bash', [script], {
    cwd: workspace,
    env: baseEnv(root),
    timeout: STEP_TIMEOUT_MS,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
  const ms = Date.now() - started;
  const timedOut = Boolean(res.error && (res.error as NodeJS.ErrnoException).code === 'ETIMEDOUT');
  const exitCode = timedOut ? 124 : res.status ?? 1;
  const raw = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  return { name, exitCode, timedOut, ms, output: raw.length > 1200 ? `${raw.slice(0, 1200)}…` : raw };
}

function snippet(step: StepResult): string {
  const text = step.output.trim().replace(/\s+/g, ' ');
  return text ? `: ${text.slice(0, 260)}` : '';
}

function qaTask(task: Task): TaskRow {
  const failures: string[] = [];
  const steps: StepResult[] = [];
  const started = Date.now();
  const { root, workspace, scriptsDir } = makeRoot();
  try {
    const scripts = stageScripts(task, scriptsDir);

    const setup = runStep('setup', scripts.setup, root, workspace);
    steps.push(setup);
    if (setup.exitCode !== 0) {
      failures.push(`setup.sh failed (exit ${setup.exitCode}${setup.timedOut ? ', timeout' : ''})${snippet(setup)}`);
    }

    if (failures.length === 0) {
      const broken = runStep('broken', scripts.check, root, workspace);
      steps.push(broken);
      if (broken.exitCode === 0) {
        failures.push('check.sh passed on the broken state (exit 0) — the check is trivial or setup is not broken');
      } else if (broken.timedOut) {
        failures.push('check.sh timed out on the broken state');
      }

      const fix = runStep('fix', scripts.solution, root, workspace);
      steps.push(fix);
      if (fix.exitCode !== 0) {
        failures.push(`solution.sh failed (exit ${fix.exitCode}${fix.timedOut ? ', timeout' : ''})${snippet(fix)}`);
      }

      if (fix.exitCode === 0) {
        const pass = runStep('pass', scripts.check, root, workspace);
        steps.push(pass);
        if (pass.exitCode !== 0) {
          failures.push(`check.sh failed after solution.sh (exit ${pass.exitCode}${pass.timedOut ? ', timeout' : ''})${snippet(pass)}`);
        }
        const again = runStep('idem', scripts.check, root, workspace);
        steps.push(again);
        if (again.exitCode !== 0) {
          failures.push(`check.sh is not idempotent (second run exit ${again.exitCode})${snippet(again)}`);
        }
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }

  // Empty workspace: check.sh must not pass without the task state.
  {
    const { root, workspace, scriptsDir } = makeRoot();
    try {
      const scripts = stageScripts(task, scriptsDir);
      const empty = runStep('empty', scripts.check, root, workspace);
      steps.push(empty);
      // A check that times out on an empty workspace is not "passing", so it is acceptable.
      if (empty.exitCode === 0) {
        failures.push('check.sh passed on an empty workspace (no setup) — the check can be satisfied trivially');
      }
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  return { task, steps, failures, pass: failures.length === 0, totalMs: Date.now() - started };
}

interface RealRow {
  task: Task;
  isolated: boolean | null;
  ok: boolean;
  detail: string;
  ms: number;
}

async function realSandboxCheck(task: Task): Promise<RealRow> {
  const started = Date.now();
  const provider = createSandboxProvider('local');
  let sandbox: Sandbox | null = null;
  try {
    sandbox = await provider.create({ task, network: false });
    const isolated = 'isolated' in sandbox ? Boolean((sandbox as { isolated?: boolean }).isolated) : null;
    const base = `.qa-tests/${task.id}`;
    for (const key of ['setup', 'check', 'solution'] as const) {
      await sandbox.writeFile(`${base}/${key}.sh`, readFileSync(join(task.dir, `${key}.sh`)));
    }
    const checkScript = `bash ${base}/check.sh`;
    const setup = await sandbox.exec(`bash ${base}/setup.sh`, { timeoutMs: STEP_TIMEOUT_MS });
    if (setup.exitCode !== 0) return { task, isolated, ok: false, detail: `setup failed (${setup.exitCode}) ${setup.stderr.slice(0, 200)}`, ms: Date.now() - started };
    const broken = await sandbox.exec(checkScript, { timeoutMs: STEP_TIMEOUT_MS });
    if (broken.exitCode === 0) return { task, isolated, ok: false, detail: 'check passed on broken state in sandbox', ms: Date.now() - started };
    const fix = await sandbox.exec(`bash ${base}/solution.sh`, { timeoutMs: STEP_TIMEOUT_MS });
    if (fix.exitCode !== 0) return { task, isolated, ok: false, detail: `solution failed (${fix.exitCode}) ${fix.stderr.slice(0, 200)}`, ms: Date.now() - started };
    const pass = await sandbox.exec(checkScript, { timeoutMs: STEP_TIMEOUT_MS });
    if (pass.exitCode !== 0) return { task, isolated, ok: false, detail: `check failed after fix (${pass.exitCode}) ${(pass.stdout + pass.stderr).slice(0, 200)}`, ms: Date.now() - started };
    return { task, isolated, ok: true, detail: 'ok', ms: Date.now() - started };
  } catch (err) {
    return { task, isolated: null, ok: false, detail: err instanceof Error ? err.message : String(err), ms: Date.now() - started };
  } finally {
    if (sandbox) await sandbox.destroy().catch(() => undefined);
  }
}

function pad(text: string, width: number): string {
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

async function main(): Promise<void> {
  const all = await loadAllTasks();
  const tasks = only ? all.filter((t) => t.id.includes(only) || t.category.includes(only as TaskCategory)) : all;
  if (tasks.length === 0) {
    console.error(`No tasks matched --only ${only}.`);
    process.exit(1);
  }

  console.log(`Skillproof task QA — ${tasks.length} task(s), timeout ${STEP_TIMEOUT_MS / 1000}s per step\n`);
  const rows: TaskRow[] = [];
  for (const task of tasks) {
    const row = qaTask(task);
    rows.push(row);
    const status = row.pass ? 'PASS' : 'FAIL';
    console.log(`${status}  ${pad(task.category, 8)} ${pad(task.id, 34)} ${String(row.totalMs).padStart(5)}ms`);
    if (verbose && row.pass) {
      console.log(`      ${row.steps.map((s) => `${s.name}:${s.exitCode}(${s.ms}ms)`).join(' ')}`);
    }
    for (const failure of row.failures) console.log(`      - ${failure}`);
  }

  const passed = rows.filter((r) => r.pass).length;
  const failed = rows.length - passed;
  const totalMs = rows.reduce((sum, r) => sum + r.totalMs, 0);
  console.log(`\nSummary: ${passed}/${rows.length} pass, ${failed} fail — ${totalMs}ms`);

  let sandboxFailures = 0;
  if (realSandbox) {
    console.log('\nReal local sandbox check (one task per category):');
    const picked: Task[] = [];
    for (const category of ['coding', 'testing', 'docs', 'git', 'review'] as const) {
      const t = rows.find((r) => r.task.category === category)?.task;
      if (t) picked.push(t);
    }
    for (const task of picked) {
      const res = await realSandboxCheck(task);
      if (!res.ok) sandboxFailures += 1;
      console.log(`  ${res.ok ? 'PASS' : 'FAIL'}  ${pad(task.category, 8)} ${pad(task.id, 34)} ${String(res.ms).padStart(5)}ms  isolated=${String(res.isolated)}  ${res.ok ? '' : res.detail}`);
    }
  }

  if (failed > 0 || sandboxFailures > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});

// Keep unused import from tripping strict lint in editors.
void run;
void existsSync;

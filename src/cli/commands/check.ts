/**
 * `skillproof check <locator>` — fetch, scan, A/B test, score, report.
 */
import { resolve } from 'node:path';
import { DEFAULT_RUNS_PER_SIDE } from '../../core/config.js';
import { EnvironmentError, UsageError } from '../../core/errors.js';
import type {
  AdapterAvailability,
  AgentAdapter,
  ResultDocument,
  SandboxKind,
  ScanResult,
  Task,
  TaskCategory,
} from '../../core/types.js';
import { fetchSkill } from '../../fetch/index.js';
import { badgeMarkdown, buildResult, formatScorecard } from '../../report/index.js';
import { getAdapter, runCheck } from '../../runner/index.js';
import { scanSkill } from '../../scan/index.js';
import { scoreResult } from '../../score/index.js';
import { CATEGORIES, detectCategory, selectTasks } from '../../tasks/index.js';
import { mergeCheatFlags } from '../cheats.js';
import {
  colorEnabled,
  colorsFor,
  resolveColorFlag,
  type Colors,
  type Runtime,
} from '../ui.js';
import { adapterNotReady, writeTextFile } from './shared.js';

export interface CheckRawOptions {
  adapter?: string;
  model?: string;
  runs?: string;
  category?: string;
  tasks?: string;
  sandbox?: string;
  json?: boolean;
  badge?: boolean;
  out?: string;
  ref?: string;
  path?: string;
  keep?: boolean;
  color?: boolean;
  verbose?: boolean;
}

export interface CheckOptions {
  locator: string;
  adapter: string;
  model: string | undefined;
  runs: number;
  category: TaskCategory | undefined;
  tasks: string | undefined;
  sandbox: SandboxKind | 'auto';
  json: boolean;
  badge: boolean;
  out: string | undefined;
  ref: string | undefined;
  path: string | undefined;
  keep: boolean;
  color: boolean;
  verbose: boolean;
}

const SANDBOX_KINDS: readonly string[] = ['auto', 'docker', 'local'];

export function parseRuns(value: string | undefined): number {
  if (value === undefined) return DEFAULT_RUNS_PER_SIDE;
  const raw = String(value).trim();
  if (!/^\d+$/.test(raw)) {
    throw new UsageError(`--runs must be a whole number between 1 and 50 (got "${value}").`, 'Use --runs 3 for a quick check or --runs 10 for a tighter interval.');
  }
  const n = Number.parseInt(raw, 10);
  if (n < 1 || n > 50) {
    throw new UsageError(`--runs must be between 1 and 50 (got ${n}).`, 'Use --runs 3 for a quick check or --runs 10 for a tighter interval.');
  }
  return n;
}

export function parseCategory(value: string): TaskCategory {
  const v = value.trim().toLowerCase();
  if (!(CATEGORIES as readonly string[]).includes(v)) {
    throw new UsageError(`Unknown category "${value}".`, `Use one of: ${CATEGORIES.join(', ')}.`);
  }
  return v as TaskCategory;
}

export function parseSandbox(value: string | undefined): SandboxKind | 'auto' {
  const v = (value ?? 'auto').trim().toLowerCase();
  if (!SANDBOX_KINDS.includes(v)) {
    throw new UsageError(`Unknown sandbox "${value}".`, 'Use auto, docker or local.');
  }
  return v as SandboxKind | 'auto';
}

export function parseCheckOptions(locator: string, raw: CheckRawOptions, runtime: Runtime): CheckOptions {
  const loc = (locator ?? '').trim();
  if (!loc) {
    throw new UsageError('Missing skill locator.', 'Pass a GitHub skill (owner/repo) or a local folder (./my-skill). Example: skillproof check anthropics/skills/skills/pdf');
  }
  const adapter = (raw.adapter ?? 'claude-code').trim();
  if (!adapter) {
    throw new UsageError('--adapter needs an adapter id.', 'Use one of: claude-code, codex, cursor, opencode, scripted.');
  }
  const color = colorEnabled(resolveColorFlag(raw.color, runtime.globalColor), runtime.env, process.stdout);
  return {
    locator: loc,
    adapter,
    model: raw.model?.trim() ? raw.model.trim() : undefined,
    runs: parseRuns(raw.runs),
    category: raw.category ? parseCategory(raw.category) : undefined,
    tasks: raw.tasks,
    sandbox: parseSandbox(raw.sandbox),
    json: Boolean(raw.json),
    badge: Boolean(raw.badge),
    out: raw.out?.trim() ? raw.out.trim() : undefined,
    ref: raw.ref?.trim() ? raw.ref.trim() : undefined,
    path: raw.path?.trim() ? raw.path.trim() : undefined,
    keep: Boolean(raw.keep),
    color,
    verbose: Boolean(raw.verbose),
  };
}

async function pickTasks(opts: CheckOptions, skill: Parameters<typeof detectCategory>[0]): Promise<Task[]> {
  if (opts.tasks !== undefined && opts.tasks.trim() !== '') {
    const trimmed = opts.tasks.trim();
    if (trimmed.toLowerCase() === 'all') return selectTasks({ all: true });
    const ids = trimmed
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (ids.length === 0) {
      throw new UsageError('--tasks needs task ids or "all".', 'Example: --tasks implement-slugify-001,fix-failing-test-001');
    }
    return selectTasks({ ids });
  }
  const category = opts.category ?? detectCategory(skill);
  return selectTasks({ category });
}

export interface BadgeLine {
  label: 'Badge' | 'Page' | 'Markdown' | 'Note';
  value: string;
}

/**
 * Lines printed by `--badge`. A local skill id (`local/<slug>`) is never
 * published to the site, so the CLI prints a note instead of a Markdown
 * snippet that would point to a dead badge and page.
 */
export function badgeOutput(result: ResultDocument): BadgeLine[] {
  const lines: BadgeLine[] = [
    { label: 'Badge', value: result.badges.svg },
    { label: 'Page', value: result.badges.page },
  ];
  if (result.id.startsWith('local/')) {
    lines.push({
      label: 'Note',
      value:
        'Local skill: this badge and page are not live yet. Add the result JSON to data/results/ and rebuild the site to publish them, or check the GitHub skill (owner/repo) to get a live page.',
    });
  } else {
    lines.push({ label: 'Markdown', value: badgeMarkdown(result) });
  }
  return lines;
}

export function paintRiskLevel(c: Colors, level: string): string {
  if (level === 'HIGH') return c.red(c.bold(level));
  if (level === 'MEDIUM') return c.yellow(c.bold(level));
  return c.green(c.bold(level));
}

/** Builds a printable summary of the raw runs, used with --verbose. */
export function rawRunSummary(result: ResultDocument): string {
  const base = result.runs.filter((r) => r.side === 'baseline');
  const skill = result.runs.filter((r) => r.side === 'skill');
  const passes = (list: typeof base): number => list.filter((r) => r.success).length;
  const flags = result.runs.reduce((sum, r) => sum + r.cheatFlags.length, 0);
  return `Raw runs: ${result.runs.length} (baseline ${passes(base)}/${base.length} pass, skill ${passes(skill)}/${skill.length} pass, cheat flags ${flags})`;
}

/** Runs the full check command. Throws SkillproofError for user-facing failures. */
export async function executeCheck(locator: string, raw: CheckRawOptions, runtime: Runtime): Promise<void> {
  const opts = parseCheckOptions(locator, raw, runtime);
  const c = colorsFor(opts.color);
  const out = runtime.io.stdout;
  const err = runtime.io.stderr;
  const stderrTTY = Boolean((process.stderr as { isTTY?: boolean }).isTTY);
  const showProgress = opts.verbose || (!opts.json && stderrTTY);
  const progress = (line: string): void => {
    if (showProgress) err(`${c.dim('→')} ${line}\n`);
  };
  // With --json, stdout must stay pure JSON: badge lines and file notes go to stderr.
  const trailing = opts.json ? err : out;

  const fetched = await fetchSkill(opts.locator, { ref: opts.ref, path: opts.path, keep: opts.keep });
  const { skill } = fetched;
  try {
    progress(`Fetched ${c.bold(skill.id)} (${skill.files.length} file${skill.files.length === 1 ? '' : 's'})`);

    const scan: ScanResult = scanSkill(skill);
    progress(`Static scan: ${paintRiskLevel(c, scan.level)} risk, score ${scan.score}/100 — ${scan.summary}`);

    // Resolve the adapter before spending time on tasks.
    const adapter: AgentAdapter = getAdapter(opts.adapter);
    const availability: AdapterAvailability = await adapter.detect();
    if (!availability.available) throw adapterNotReady(adapter, availability);

    const tasks = await pickTasks(opts, skill);
    const model = opts.model ?? adapter.defaultModel;
    const totalRuns = tasks.length * opts.runs * 2;
    const modelNote = model && model !== 'default' ? ` (${model})` : '';
    progress(
      `Running ${opts.runs} run${opts.runs === 1 ? '' : 's'} per side × ${tasks.length} task${tasks.length === 1 ? '' : 's'} (${totalRuns} runs) with ${adapter.label}${modelNote}${adapter.simulated ? ' [offline simulator]' : ''}…`,
    );

    const runner = await runCheck({
      skill,
      tasks,
      runsPerSide: opts.runs,
      adapter,
      model,
      sandbox: opts.sandbox,
      env: runtime.env,
      onProgress: (event) => {
        if (!opts.verbose) return;
        if (event.type === 'run-end') {
          const verdict = event.success ? c.green('pass') : c.red('fail');
          err(`${c.dim('·')} ${event.taskId} ${event.side} #${event.run}: ${verdict}\n`);
        }
      },
    });

    // Runtime cheat flags become high-risk findings before scoring.
    const mergedRisk = mergeCheatFlags(scan, runner.runs);
    const scored = scoreResult(runner.tasks, runner.runs, mergedRisk, opts.runs);
    const result = buildResult({
      skill,
      scan: mergedRisk,
      scored,
      runs: runner.runs,
      environment: runner.environment,
      tier: 'quick',
    });

    if (opts.json) {
      out(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      out(`\n${formatScorecard(result, { color: opts.color, showRaw: opts.verbose })}\n`);
      if (opts.verbose) out(`  ${rawRunSummary(result)}\n\n`);
    }

    if (opts.out) {
      const file = resolve(opts.out);
      await writeTextFile(file, `${JSON.stringify(result, null, 2)}\n`);
      trailing(`${c.dim('Wrote')} ${file}\n`);
    }

    if (opts.badge) {
      for (const line of badgeOutput(result)) {
        const pad = ' '.repeat(Math.max(1, 10 - line.label.length));
        trailing(`${c.bold(line.label)}${pad}${line.value}\n`);
      }
    }

    progress(`Done: ${result.score.total}/100, grade ${result.score.grade} — ${result.score.headline}`);
  } finally {
    await fetched.cleanup();
  }
}


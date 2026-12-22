#!/usr/bin/env node
/**
 * Seed the public leaderboard from real public skills.
 *
 *   npx tsx scripts/seed.ts [--adapter scripted] [--runs 10] [--only <substr>]
 *                           [--limit <n>] [--concurrency 6] [--clean]
 *
 * For every entry in seed/skills.json this runs the same pipeline as the CLI:
 * fetch -> static scan -> pick tasks for the category -> A/B runs -> merge
 * cheat flags -> score -> build + validate the ResultDocument -> write
 * data/results/<owner>__<slug>.json.
 *
 * Without API keys the only working adapter is `scripted` (the offline
 * simulator). Its results carry engine.simulated = true and are labeled as
 * preview data everywhere. Pass --adapter claude-code (and set the key) to
 * replace rows with real agent runs.
 */
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_RUNS_PER_SIDE } from '../src/core/config.js';
import { EnvironmentError, SkillproofError, UsageError } from '../src/core/errors.js';
import type { ResultDocument, ScanResult, TaskCategory } from '../src/core/types.js';
import { idToFileName, isoSeconds, round, signed } from '../src/core/util.js';
import { fetchSkill } from '../src/fetch/index.js';
import { buildResult } from '../src/report/index.js';
import { getAdapter, runCheck } from '../src/runner/index.js';
import { scanSkill } from '../src/scan/index.js';
import { scoreResult, verdictLabel } from '../src/score/index.js';
import { validateResult } from '../src/schema/index.js';
import { CATEGORIES, selectTasks } from '../src/tasks/index.js';
import { mergeCheatFlags } from '../src/cli/cheats.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = join(REPO_ROOT, 'seed', 'skills.json');
const RESULTS_DIR = join(REPO_ROOT, 'data', 'results');

interface ManifestEntry {
  locator: string;
  category: TaskCategory;
}

interface SeedRow {
  id: string;
  locator: string;
  category: TaskCategory;
  score: number;
  grade: string;
  deltaPp: number;
  ciLowPp: number;
  ciHighPp: number;
  verdict: string;
  risk: string;
  ms: number;
  file: string;
}

interface SeedFailure {
  locator: string;
  message: string;
  hint?: string;
  ms: number;
}

const HELP = `Seed the Skillproof leaderboard.

Usage: npx tsx scripts/seed.ts [options]

Options:
  --adapter <id>       Agent adapter (default: scripted). Real adapters need keys.
  --runs <n>           Runs per side (default: 10 for scripted, 3 for real adapters).
  --only <substr>      Only seed entries whose locator contains this text.
  --limit <n>          Seed at most n entries after filtering.
  --concurrency <n>    Skills processed in parallel (default: 6 scripted, 1 real).
  --clean              Delete existing data/results/*.json before seeding.
  --help               Show this help.

Examples:
  npx tsx scripts/seed.ts --clean
  npx tsx scripts/seed.ts --only anthropics/pdf --runs 10
  npx tsx scripts/seed.ts --adapter claude-code --runs 3 --clean
`;

function parsePositiveInt(value: string | undefined, name: string, min: number, max: number): number | undefined {
  if (value === undefined) return undefined;
  const raw = String(value).trim();
  if (!/^\d+$/.test(raw)) throw new UsageError(`${name} must be a whole number between ${min} and ${max} (got "${value}").`);
  const n = Number.parseInt(raw, 10);
  if (n < min || n > max) throw new UsageError(`${name} must be between ${min} and ${max} (got ${n}).`);
  return n;
}

async function loadManifest(): Promise<ManifestEntry[]> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  } catch (err) {
    throw new SkillproofError(`Can not read the seed manifest at ${MANIFEST_PATH}.`, {
      hint: 'Each entry needs { "locator": "owner/repo[/path]", "category": "coding|testing|docs|git|review" }.',
      cause: err,
    });
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new SkillproofError('seed/skills.json must be a non-empty array.');
  }
  const seen = new Set<string>();
  const entries: ManifestEntry[] = [];
  for (const [i, item] of raw.entries()) {
    if (item === null || typeof item !== 'object') throw new SkillproofError(`seed/skills.json entry ${i + 1} is not an object.`);
    const locator = typeof (item as { locator?: unknown }).locator === 'string' ? (item as { locator: string }).locator.trim() : '';
    const category = (item as { category?: unknown }).category;
    if (!locator) throw new SkillproofError(`seed/skills.json entry ${i + 1} is missing "locator".`);
    if (typeof category !== 'string' || !(CATEGORIES as readonly string[]).includes(category)) {
      throw new SkillproofError(`seed/skills.json entry ${i + 1} has an invalid category "${String(category)}".`, {
        hint: `Use one of: ${CATEGORIES.join(', ')}.`,
      });
    }
    if (seen.has(locator)) throw new SkillproofError(`seed/skills.json lists "${locator}" twice.`);
    seen.add(locator);
    entries.push({ locator, category: category as TaskCategory });
  }
  return entries;
}

function pad(text: string, width: number): string {
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

function padStart(text: string, width: number): string {
  return text.length >= width ? text : ' '.repeat(width - text.length) + text;
}

function elapsed(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

async function seedOne(entry: ManifestEntry, opts: { adapterId: string; runs: number }): Promise<SeedRow> {
  const started = Date.now();
  const adapter = getAdapter(opts.adapterId);
  const availability = await adapter.detect();
  if (!availability.available) {
    const missing = availability.missing.length > 0 ? ` (${availability.missing.join(', ')})` : '';
    throw new EnvironmentError(`Adapter "${adapter.name}" is not ready${missing}.`, {
      hint: availability.hint ?? 'Use --adapter scripted for the offline simulator.',
    });
  }

  const fetched = await fetchSkill(entry.locator);
  try {
    const { skill } = fetched;
    const scan: ScanResult = scanSkill(skill);
    const tasks = await selectTasks({ category: entry.category });
    const runsPerSide = opts.runs;

    const runner = await runCheck({
      skill,
      tasks,
      runsPerSide,
      adapter,
      model: adapter.defaultModel,
      sandbox: adapter.simulated ? 'local' : 'auto',
      network: !adapter.simulated,
      env: process.env,
    });

    const mergedRisk = mergeCheatFlags(scan, runner.runs);
    const scored = scoreResult(runner.tasks, runner.runs, mergedRisk, runsPerSide);
    const result: ResultDocument = buildResult({
      skill,
      scan: mergedRisk,
      scored,
      runs: runner.runs,
      environment: runner.environment,
      tier: 'quick',
    });
    const check = validateResult(result);
    if (!check.valid) {
      throw new SkillproofError(`Result for ${skill.id} failed schema validation: ${check.errors[0]}`);
    }

    const fileName = `${idToFileName(result.id)}.json`;
    await writeFile(join(RESULTS_DIR, fileName), `${JSON.stringify(result, null, 2)}\n`, 'utf8');

    return {
      id: result.id,
      locator: entry.locator,
      category: entry.category,
      score: result.score.total,
      grade: result.score.grade,
      deltaPp: result.impact.deltaPp,
      ciLowPp: result.impact.ciLowPp,
      ciHighPp: result.impact.ciHighPp,
      verdict: result.impact.verdict,
      risk: result.risk.level,
      ms: Date.now() - started,
      file: fileName,
    };
  } finally {
    await fetched.cleanup();
  }
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      adapter: { type: 'string' },
      runs: { type: 'string' },
      only: { type: 'string' },
      limit: { type: 'string' },
      concurrency: { type: 'string' },
      clean: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    strict: true,
    allowPositionals: false,
  });
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }

  const adapterId = (values.adapter ?? 'scripted').trim() || 'scripted';
  const adapter = getAdapter(adapterId);
  const runs = parsePositiveInt(values.runs, '--runs', 1, 50) ?? (adapter.simulated ? 10 : DEFAULT_RUNS_PER_SIDE);
  const limit = parsePositiveInt(values.limit, '--limit', 1, 500);
  const concurrency = parsePositiveInt(values.concurrency, '--concurrency', 1, 16) ?? (adapter.simulated ? 6 : 1);
  const only = values.only?.trim();

  let entries = await loadManifest();
  if (only) entries = entries.filter((e) => e.locator.includes(only));
  if (limit !== undefined) entries = entries.slice(0, limit);
  if (entries.length === 0) throw new UsageError('No manifest entries matched.');

  const availability = await adapter.detect();
  if (!availability.available) {
    const missing = availability.missing.length > 0 ? ` (${availability.missing.join(', ')})` : '';
    throw new EnvironmentError(`Adapter "${adapter.name}" is not ready${missing}.`, {
      hint: availability.hint ?? 'Use --adapter scripted for the offline simulator, or set the adapter API key.',
    });
  }

  await mkdir(RESULTS_DIR, { recursive: true });
  if (values.clean) {
    const old = (await readdir(RESULTS_DIR)).filter((name) => name.endsWith('.json'));
    for (const name of old) await rm(join(RESULTS_DIR, name), { force: true });
    process.stdout.write(`Cleared ${old.length} existing result file${old.length === 1 ? '' : 's'}.\n`);
  }

  process.stdout.write(`\nSkillproof seed — ${entries.length} skill${entries.length === 1 ? '' : 's'} · adapter ${adapter.name} · ${runs} run${runs === 1 ? '' : 's'} per side · concurrency ${concurrency}\n`);
  if (adapter.simulated) {
    process.stdout.write('These runs use the offline simulator. Results are marked simulated and labeled as preview data.\n');
  }
  process.stdout.write(`Started ${isoSeconds()}\n\n`);

  const rows: SeedRow[] = [];
  const failures: SeedFailure[] = [];
  const usedIds = new Map<string, string>();
  const total = entries.length;
  let done = 0;
  let next = 0;
  const startedAll = Date.now();

  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= entries.length) return;
      const entry = entries[index]!;
      const t0 = Date.now();
      try {
        const row = await seedOne(entry, { adapterId, runs });
        done += 1;
        const previous = usedIds.get(row.id);
        if (previous) {
          // Two locators resolved to the same owner/slug id: the later file would overwrite the first.
          failures.push({
            locator: entry.locator,
            message: `Duplicate result id "${row.id}" (already written from ${previous}); skipped.`,
            ms: Date.now() - t0,
          });
          await rm(join(RESULTS_DIR, row.file), { force: true }).catch(() => undefined);
        } else {
          usedIds.set(row.id, entry.locator);
          rows.push(row);
          process.stdout.write(
            `[${String(done).padStart(2)}/${total}] ${pad(row.id, 30)} ${pad(row.category, 8)} ${padStart(String(row.score), 3)} ${pad(row.grade, 3)} ${pad(signed(row.deltaPp), 6)}pp CI [${signed(row.ciLowPp)}, ${signed(row.ciHighPp)}] ${pad(row.verdict, 15)} ${pad(row.risk, 6)} ${elapsed(row.ms).padStart(6)}\n`,
          );
        }
      } catch (err) {
        done += 1;
        const message = err instanceof Error ? err.message : String(err);
        const hint = err instanceof SkillproofError ? err.hint : undefined;
        failures.push({ locator: entry.locator, message, hint, ms: Date.now() - t0 });
        process.stdout.write(`[${String(done).padStart(2)}/${total}] FAILED ${entry.locator}: ${message}\n`);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, () => worker()));

  rows.sort((a, b) => b.deltaPp - a.deltaPp || b.score - a.score || a.id.localeCompare(b.id));

  process.stdout.write('\nResults (sorted by Impact, the leaderboard rule)\n');
  process.stdout.write(`${pad('Skill', 30)} ${pad('Category', 8)} ${padStart('Score', 5)} ${pad('Grade', 5)} ${pad('Impact', 16)} ${pad('Risk', 7)} Time\n`);
  process.stdout.write(`${'-'.repeat(30)} ${'-'.repeat(8)} ${'-'.repeat(5)} ${'-'.repeat(5)} ${'-'.repeat(16)} ${'-'.repeat(7)} ${'-'.repeat(6)}\n`);
  for (const r of rows) {
    process.stdout.write(
      `${pad(r.id, 30)} ${pad(r.category, 8)} ${padStart(String(r.score), 5)} ${pad(r.grade, 5)} ${pad(`${signed(r.deltaPp)} [${signed(r.ciLowPp)},${signed(r.ciHighPp)}]`, 16)} ${pad(r.risk, 7)} ${elapsed(r.ms)}\n`,
    );
  }

  const count = <T extends string>(values: T[]): string =>
    [...values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<string, number>())]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k, n]) => `${k} ${n}`)
      .join(' · ');

  process.stdout.write('\nDistributions\n');
  process.stdout.write(`  Grades:     ${count(rows.map((r) => r.grade))}\n`);
  process.stdout.write(`  Verdicts:   ${count(rows.map((r) => verdictLabel(r.verdict as ResultDocument['impact']['verdict'])))}\n`);
  process.stdout.write(`  Risk:       ${count(rows.map((r) => r.risk))}\n`);
  process.stdout.write(`  Categories: ${count(rows.map((r) => r.category))}\n`);
  process.stdout.write(`  Owners:     ${count(rows.map((r) => r.id.split('/')[0]!))}\n`);
  const median = (nums: number[]): number => {
    const s = [...nums].sort((a, b) => a - b);
    if (s.length === 0) return 0;
    const mid = Math.floor(s.length / 2);
    return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  };
  process.stdout.write(`  Median score: ${round(median(rows.map((r) => r.score)), 1)} · Median impact: ${signed(median(rows.map((r) => r.deltaPp)))}pp\n`);

  process.stdout.write(`\nWrote ${rows.length} result${rows.length === 1 ? '' : 's'} to data/results/ in ${elapsed(Date.now() - startedAll)}.\n`);
  if (failures.length > 0) {
    process.stdout.write(`\n${failures.length} failed:\n`);
    for (const f of failures) process.stdout.write(`  - ${f.locator}: ${f.message}${f.hint ? ` (${f.hint})` : ''}\n`);
    return 1;
  }
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    if (err instanceof SkillproofError) {
      process.stderr.write(`error: ${err.message}\n`);
      if (err.hint) process.stderr.write(`hint: ${err.hint}\n`);
      process.exitCode = err.exitCode;
    } else {
      process.stderr.write(`error: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
      process.exitCode = 1;
    }
  });

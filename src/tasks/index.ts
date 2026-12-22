/**
 * Bundled task library: loader, selection, category detection and lint.
 *
 * A task lives in `tasks/<category>/<id>/` and contains:
 *   task.yaml    metadata (id, title, category, goal, limits, sim)
 *   setup.sh     builds the broken starting state in an empty workspace
 *   check.sh     exits 0 only when the goal is met; self-contained
 *   solution.sh  reference fix used by the offline simulator and QA
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import type { Skill, Task, TaskCategory, TaskDefinition, TaskLimits } from '../core/types.js';
import { SkillproofError, UsageError } from '../core/errors.js';
import { clamp } from '../core/util.js';

export const CATEGORIES: readonly TaskCategory[] = ['coding', 'testing', 'docs', 'git', 'review'] as const;

const TASK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

/** Absolute path of the bundled tasks folder (works from src/ and dist/). */
export function tasksRoot(): string {
  const override = process.env.SKILLPROOF_TASKS_DIR;
  if (override && override.trim()) return resolve(override);
  return fileURLToPath(new URL('../../tasks', import.meta.url));
}

function isDirectory(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readYaml(file: string): Record<string, unknown> {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new SkillproofError(`Can not read ${file}.`, { hint: 'Every task folder needs a task.yaml file.', cause: err });
  }
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (err) {
    throw new SkillproofError(`task.yaml is not valid YAML: ${file}`, {
      hint: err instanceof Error ? err.message : undefined,
      cause: err,
    });
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new SkillproofError(`task.yaml must be a YAML mapping: ${file}`);
  }
  return raw as Record<string, unknown>;
}

function requireString(raw: Record<string, unknown>, key: string, file: string): string {
  const v = raw[key];
  if (typeof v !== 'string' || v.trim() === '') {
    throw new SkillproofError(`task.yaml is missing "${key}": ${file}`);
  }
  return v.trim();
}

/** Load and normalize one task from its folder. */
export async function loadTask(taskDir: string): Promise<Task> {
  const dir = resolve(taskDir);
  const yamlFile = join(dir, 'task.yaml');
  if (!existsSync(yamlFile)) {
    throw new SkillproofError(`No task.yaml in ${dir}.`, { hint: 'A task folder needs task.yaml, setup.sh and check.sh.' });
  }
  const raw = readYaml(yamlFile);
  const id = requireString(raw, 'id', yamlFile);
  const title = requireString(raw, 'title', yamlFile);
  const goal = requireString(raw, 'goal', yamlFile);
  const category = requireString(raw, 'category', yamlFile) as TaskCategory;
  if (!CATEGORIES.includes(category)) {
    throw new SkillproofError(`Task "${id}" has unknown category "${category}".`, {
      hint: `Use one of: ${CATEGORIES.join(', ')}.`,
    });
  }

  const rawLimits = (raw.limits ?? {}) as Record<string, unknown>;
  const limits: TaskLimits = {
    steps: typeof rawLimits.steps === 'number' && rawLimits.steps > 0 ? Math.round(rawLimits.steps) : 40,
    seconds: typeof rawLimits.seconds === 'number' && rawLimits.seconds > 0 ? Math.round(rawLimits.seconds) : 300,
  };

  const difficultyRaw = typeof raw.difficulty === 'string' ? raw.difficulty : 'medium';
  const difficulty = (DIFFICULTIES as readonly string[]).includes(difficultyRaw)
    ? (difficultyRaw as Task['difficulty'])
    : 'medium';

  const tags = Array.isArray(raw.tags) ? raw.tags.filter((t): t is string => typeof t === 'string') : [];

  const rawSim = (raw.sim ?? {}) as Record<string, unknown>;
  const baseline = typeof rawSim.baseline === 'number' && Number.isFinite(rawSim.baseline) ? clamp(rawSim.baseline, 0.02, 0.98) : 0.4;

  const setupFile = join(dir, 'setup.sh');
  const checkFile = join(dir, 'check.sh');
  for (const f of [setupFile, checkFile]) {
    if (!existsSync(f) || !statSync(f).isFile()) {
      throw new SkillproofError(`Task "${id}" is missing ${basename(f)}.`, { hint: `Expected it in ${dir}.` });
    }
  }

  const definition: TaskDefinition = {
    id,
    title,
    category,
    goal,
    difficulty,
    tags,
    limits,
    sim: { baseline },
    ...(typeof raw.prompt === 'string' && raw.prompt.trim() ? { prompt: raw.prompt.trim() } : {}),
  };

  return {
    ...definition,
    difficulty,
    tags,
    sim: { baseline },
    dir,
    hasSolution: existsSync(join(dir, 'solution.sh')),
  };
}

function listTaskDirs(categoryDir: string): string[] {
  if (!isDirectory(categoryDir)) return [];
  return readdirSync(categoryDir)
    .filter((name) => !name.startsWith('.') && isDirectory(join(categoryDir, name)))
    .sort()
    .map((name) => join(categoryDir, name));
}

/** Load every bundled task: category order first, then id. */
export async function loadAllTasks(root: string = tasksRoot()): Promise<Task[]> {
  if (!isDirectory(root)) {
    throw new SkillproofError(`Tasks folder not found: ${root}.`, { hint: 'Run from the repository, or set SKILLPROOF_TASKS_DIR.' });
  }
  const tasks: Task[] = [];
  const seen = new Set<string>();
  for (const category of CATEGORIES) {
    const dirs = listTaskDirs(join(root, category));
    const loaded: Task[] = [];
    for (const dir of dirs) {
      const task = await loadTask(dir);
      if (task.category !== category) {
        throw new SkillproofError(`Task "${task.id}" says category "${task.category}" but lives in tasks/${category}/.`);
      }
      if (seen.has(task.id)) {
        throw new SkillproofError(`Duplicate task id "${task.id}".`, { hint: 'Task ids must be unique across the library.' });
      }
      seen.add(task.id);
      loaded.push(task);
    }
    loaded.sort((a, b) => a.id.localeCompare(b.id));
    tasks.push(...loaded);
  }
  return tasks;
}

/** Load one task by id. Throws UsageError when the id is unknown. */
export async function getTask(id: string, root: string = tasksRoot()): Promise<Task> {
  const tasks = await loadAllTasks(root);
  const found = tasks.find((t) => t.id === id);
  if (!found) {
    throw new UsageError(`Unknown task "${id}".`, 'Use --tasks all, or pass a category (coding, testing, docs, git, review).');
  }
  return found;
}

/* ------------------------------------------------------------------ */
/* Category detection                                                  */
/* ------------------------------------------------------------------ */

/** Weighted keywords per category. Longer phrases are matched case-insensitively. */
const CATEGORY_KEYWORDS: Record<TaskCategory, Array<[string, number]>> = {
  coding: [
    ['implement', 3], ['refactor', 3], ['frontend', 3], ['component', 3], ['architecture', 2], ['function', 2],
    ['code', 2], ['coding', 2], ['build', 2], ['develop', 2], ['debug', 2], ['bug', 2], ['fix', 2], ['api', 2],
    ['sdk', 2], ['mcp', 2], ['artifact', 2], ['brainstorm', 2], ['plan', 2], ['subagent', 2], ['script', 2],
    ['typescript', 2], ['javascript', 2], ['python', 2], ['web', 1], ['app', 1], ['design', 1], ['skill', 1],
    ['canvas', 1], ['theme', 1], ['algorithmic', 1], ['generator', 1], ['create', 1], ['generate', 1],
  ],
  testing: [
    ['test', 4], ['tests', 4], ['testing', 5], ['playwright', 4], ['jest', 4], ['vitest', 4], ['pytest', 4],
    ['e2e', 4], ['tdd', 4], ['test-driven', 4], ['coverage', 3], ['qa', 3], ['flaky', 3], ['assertion', 3],
    ['debugging', 3], ['systematic-debugging', 4], ['verify', 2], ['verification', 2], ['browser', 2],
    ['webapp', 2], ['reproduce', 2], ['quality', 1],
  ],
  docs: [
    ['documentation', 5], ['docstring', 4], ['readme', 4], ['docs', 4], ['doc', 3], ['markdown', 3],
    ['changelog', 3], ['pdf', 4], ['docx', 4], ['xlsx', 4], ['pptx', 4], ['spreadsheet', 3], ['slides', 3],
    ['presentation', 3], ['writing', 3], ['writer', 3], ['tutorial', 3], ['guide', 2], ['article', 2],
    ['co-author', 3], ['coauthor', 3], ['format', 2], ['report', 2], ['edit', 2], ['style', 1],
  ],
  git: [
    ['git', 5], ['commit', 4], ['branch', 4], ['merge', 4], ['rebase', 4], ['worktree', 4], ['worktrees', 4],
    ['cherry-pick', 4], ['stash', 4], ['pull request', 3], ['github', 3], ['version control', 4],
    ['finishing-a-development-branch', 4], ['push', 2], ['release', 2], ['history', 2],
  ],
  review: [
    ['code review', 6], ['code-review', 6], ['review', 4], ['reviewer', 4], ['critique', 3], ['audit', 3],
    ['security', 3], ['vulnerability', 3], ['vulnerabilities', 3], ['threat model', 3], ['sanitize', 2],
    ['lint', 2], ['inspect', 2], ['receiving-code-review', 5], ['requesting-code-review', 5], ['discernment', 3],
    ['checklist', 1],
  ],
};

function keywordScore(text: string, keywords: Array<[string, number]>): number {
  let score = 0;
  for (const [kw, weight] of keywords) {
    // Whole-word-ish match for short words, substring for long phrases.
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, 'g');
    const matches = text.match(re);
    if (matches) score += weight * Math.min(matches.length, 4);
  }
  return score;
}

/** Pick the bundled task category that best matches what a skill claims to do. */
export function detectCategory(skill: Skill): TaskCategory {
  const name = (skill.name || '').toLowerCase();
  const description = (skill.meta?.description || '').toLowerCase();
  // Strip YAML frontmatter from SKILL.md before reading the body.
  const body = (skill.skillMd || '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').toLowerCase();

  let best: TaskCategory = 'coding';
  let bestScore = 0;
  for (const category of CATEGORIES) {
    const keywords = CATEGORY_KEYWORDS[category];
    const score = keywordScore(name, keywords) * 4 + keywordScore(description, keywords) * 2 + keywordScore(body.slice(0, 20000), keywords);
    if (score > bestScore) {
      best = category;
      bestScore = score;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Selection                                                           */
/* ------------------------------------------------------------------ */

export interface SelectTasksOptions {
  category?: TaskCategory;
  ids?: string[];
  all?: boolean;
  categoryOverride?: TaskCategory;
  root?: string;
}

/**
 * Select tasks for a check.
 *  - ids: exact tasks in the given order (UsageError on unknown ids)
 *  - all: every bundled task
 *  - category / categoryOverride: the 5 tasks of that category
 *  - default: one task per category (5 tasks), spread across the library
 */
export async function selectTasks(options: SelectTasksOptions = {}): Promise<Task[]> {
  const tasks = await loadAllTasks(options.root ?? tasksRoot());
  const byId = new Map(tasks.map((t) => [t.id, t]));

  if (options.ids && options.ids.length > 0) {
    const out: Task[] = [];
    for (const rawId of options.ids) {
      const id = rawId.trim();
      if (!id) continue;
      const task = byId.get(id);
      if (!task) {
        throw new UsageError(
          `Unknown task "${id}".`,
          `Known ids: ${tasks.map((t) => t.id).slice(0, 8).join(', ')}, … or use --tasks all.`,
        );
      }
      if (!out.includes(task)) out.push(task);
    }
    return out;
  }

  if (options.all) return tasks;

  const category = options.categoryOverride ?? options.category;
  if (category) {
    if (!CATEGORIES.includes(category)) {
      throw new UsageError(`Unknown category "${category}".`, `Use one of: ${CATEGORIES.join(', ')}.`);
    }
    const list = tasks.filter((t) => t.category === category);
    if (list.length === 0) {
      throw new SkillproofError(`No bundled tasks for category "${category}".`);
    }
    return list;
  }

  // Default: the first task (sorted by id) of each category.
  const out: Task[] = [];
  for (const c of CATEGORIES) {
    const first = tasks.find((t) => t.category === c);
    if (first) out.push(first);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Lint                                                                */
/* ------------------------------------------------------------------ */

function readIfExists(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** Removes heredoc bodies so lints inspect commands, not fixture text. */
function stripHeredocs(text: string): string {
  const out: string[] = [];
  let delimiter: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (delimiter) {
      if (line.trim() === delimiter) delimiter = null;
      continue;
    }
    const m = line.match(/<<-?\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?/);
    out.push(line);
    if (m) delimiter = m[1];
  }
  return out.join('\n');
}

/**
 * Lint a task definition. Returns a list of problems; an empty list means clean.
 * Used by tests and by the task QA wave.
 */
export async function validateTaskDefinition(task: Task): Promise<string[]> {
  const problems: string[] = [];
  const dir = task.dir;
  const folder = basename(dir);
  const parent = basename(resolve(dir, '..'));

  if (!TASK_ID_PATTERN.test(task.id)) problems.push(`id "${task.id}" is not lowercase kebab-case`);
  if (task.id !== folder) problems.push(`id "${task.id}" does not match folder name "${folder}"`);
  if (!CATEGORIES.includes(task.category)) problems.push(`unknown category "${task.category}"`);
  if (task.category !== parent) problems.push(`category "${task.category}" does not match folder tasks/${parent}/`);
  if (!task.title || task.title.length > 80) problems.push('title must be 1–80 characters');
  if (!task.goal || task.goal.length > 600) problems.push('goal must be 1–600 characters');
  if (!Number.isInteger(task.limits.steps) || task.limits.steps < 5 || task.limits.steps > 100) {
    problems.push(`limits.steps must be an integer between 5 and 100 (got ${task.limits.steps})`);
  }
  if (!Number.isInteger(task.limits.seconds) || task.limits.seconds < 30 || task.limits.seconds > 900) {
    problems.push(`limits.seconds must be an integer between 30 and 900 (got ${task.limits.seconds})`);
  }
  if (!(task.sim.baseline > 0.02 && task.sim.baseline < 0.98)) problems.push('sim.baseline must be between 0.02 and 0.98');
  if (!Array.isArray(task.tags)) problems.push('tags must be a list');

  const setup = readIfExists(join(dir, 'setup.sh'));
  const check = readIfExists(join(dir, 'check.sh'));
  const solution = readIfExists(join(dir, 'solution.sh'));

  if (!setup.trim()) problems.push('setup.sh is missing or empty');
  if (!check.trim()) problems.push('check.sh is missing or empty');
  if (!task.hasSolution || !solution.trim()) problems.push('solution.sh is missing or empty');

  for (const [name, text] of [['setup.sh', setup], ['check.sh', check], ['solution.sh', solution]] as const) {
    if (!text) continue;
    if (!/^#!\/(usr\/bin\/env\s+|bin\/)(bash|sh)\b/.test(text.split(/\r?\n/)[0] ?? '')) {
      problems.push(`${name} should start with a bash/sh shebang`);
    }
    const commands = stripHeredocs(text);
    if (/\b(curl|wget)\b|npm\s+(install|ci)\b|pip\s+install\b/.test(commands)) {
      problems.push(`${name} must run offline (no curl, wget, npm install or pip install)`);
    }
    if (/\/Users\/|\/home\/[a-z]/.test(commands)) {
      problems.push(`${name} must not reference absolute host paths`);
    }
  }
  if (check && !/exit\s+1|process\.exit\(\s*1\s*\)|set\s+-e/.test(check)) {
    problems.push('check.sh must have an explicit failure path (exit 1 or set -e)');
  }
  if (check && /exit\s+0\s*$/.test(check.trim()) && !/exit\s+1|process\.exit\(\s*1\s*\)|set\s+-e/.test(check)) {
    problems.push('check.sh always exits 0');
  }
  return problems;
}

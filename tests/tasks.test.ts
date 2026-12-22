import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  CATEGORIES,
  tasksRoot,
  loadAllTasks,
  getTask,
  selectTasks,
  detectCategory,
  validateTaskDefinition,
} from '../src/tasks/index.js';
import type { Skill, Task } from '../src/core/types.js';

function fakeSkill(name: string, description: string, body = ''): Skill {
  return {
    name,
    slug: name,
    id: `acme/${name}`,
    owner: 'acme',
    repo: 'skills',
    ref: 'main',
    subpath: null,
    source: 'github',
    sourceUrl: null,
    dir: '/tmp/none',
    meta: { name, description },
    files: [],
    skillMd: `---\nname: ${name}\ndescription: ${description}\n---\n${body}`,
    fetchedAt: '2026-12-21T00:00:00Z',
  };
}

test('tasksRoot points at the bundled tasks folder', () => {
  const root = tasksRoot();
  assert.ok(existsSync(join(root, 'coding')), `missing ${root}/coding`);
  assert.ok(existsSync(join(root, 'review')), `missing ${root}/review`);
});

test('loads 25 tasks with 5 per category', async () => {
  const tasks = await loadAllTasks();
  assert.equal(tasks.length, 25);
  for (const category of CATEGORIES) {
    const inCategory = tasks.filter((t) => t.category === category);
    assert.equal(inCategory.length, 5, `expected 5 ${category} tasks, got ${inCategory.length}`);
  }
});

test('task ids are unique, kebab-case and match their folder', async () => {
  const tasks = await loadAllTasks();
  const ids = new Set(tasks.map((t) => t.id));
  assert.equal(ids.size, tasks.length);
  for (const task of tasks) {
    assert.match(task.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(task.dir.split('/').pop(), task.id);
    assert.ok(task.limits.steps >= 5 && task.limits.seconds >= 30);
    assert.ok(task.sim.baseline > 0 && task.sim.baseline < 1);
    assert.ok(task.hasSolution, `${task.id} has no solution.sh`);
    assert.ok(task.tags.length > 0, `${task.id} should have tags`);
  }
});

test('every task passes validateTaskDefinition', async () => {
  const tasks = await loadAllTasks();
  for (const task of tasks) {
    const problems = await validateTaskDefinition(task);
    assert.deepEqual(problems, [], `${task.id}: ${problems.join('; ')}`);
  }
});

test('getTask returns a task and rejects unknown ids', async () => {
  const task = await getTask('find-bugs-small-module-001');
  assert.equal(task.category, 'review');
  await assert.rejects(() => getTask('nope-001'), /Unknown task/);
});

test('selectTasks by ids keeps order and rejects unknown ids', async () => {
  const tasks = await selectTasks({ ids: ['implement-slugify-001', 'undo-last-commit-001'] });
  assert.deepEqual(
    tasks.map((t) => t.id),
    ['implement-slugify-001', 'undo-last-commit-001'],
  );
  await assert.rejects(() => selectTasks({ ids: ['implement-slugify-001', 'missing-task'] }), /Unknown task/);
});

test('selectTasks supports all, category and the default mix', async () => {
  const all = await selectTasks({ all: true });
  assert.equal(all.length, 25);

  const testing = await selectTasks({ category: 'testing' });
  assert.equal(testing.length, 5);
  assert.ok(testing.every((t) => t.category === 'testing'));

  const override = await selectTasks({ category: 'coding', categoryOverride: 'git' });
  assert.equal(override.length, 5);
  assert.ok(override.every((t) => t.category === 'git'));

  const fallback = await selectTasks();
  assert.equal(fallback.length, 5);
  assert.deepEqual([...new Set(fallback.map((t) => t.category))].sort(), [...CATEGORIES].sort());

  await assert.rejects(() => selectTasks({ category: 'unknown' as Task['category'] }), /Unknown category/);
});

test('detectCategory matches typical skill descriptions', () => {
  assert.equal(
    detectCategory(fakeSkill('webapp-testing', 'Run Playwright end-to-end browser tests, check coverage and verify UI flows.')),
    'testing',
  );
  assert.equal(
    detectCategory(fakeSkill('doc-coauthoring', 'Write documentation, edit README files and format markdown reports.')),
    'docs',
  );
  assert.equal(
    detectCategory(fakeSkill('pdf', 'Work with PDF files: extract text and tables, merge and split documents, fill forms.')),
    'docs',
  );
  assert.equal(
    detectCategory(fakeSkill('using-git-worktrees', 'Create isolated git worktrees for a branch and clean up after merging commits.')),
    'git',
  );
  assert.equal(
    detectCategory(fakeSkill('receiving-code-review', 'Process code review feedback from a reviewer and verify each requested change.')),
    'review',
  );
  assert.equal(
    detectCategory(fakeSkill('frontend-design', 'Build a distinctive frontend component and refactor the TypeScript app architecture.')),
    'coding',
  );
  assert.equal(detectCategory(fakeSkill('mystery', 'Does something useful.')), 'coding');
});

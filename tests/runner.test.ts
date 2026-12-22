import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCheck, type RunCheckOptions } from '../src/runner/runner.js';
import { buildTaskPrompt } from '../src/runner/prompt.js';
import { UsageError } from '../src/core/errors.js';
import { loadTask } from '../src/tasks/index.js';
import type {
  AdapterOptions,
  AgentAdapter,
  InstalledSkill,
  ProgressEvent,
  RunResult,
  Sandbox,
  Side,
  Skill,
  Task,
} from '../src/core/types.js';

const SLUGIFY_SOLUTION = `export function slugify(input) {
  const slug = String(input ?? '')
    .normalize('NFKD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return slug || 'item';
}
`;

function makeSkill(): { skill: Skill; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'sp-runner-skill-'));
  const skillMd = '---\nname: test-skill\ndescription: A skill used by the runner tests.\n---\n\n# Test skill\n\nFollow the steps.\n';
  writeFileSync(join(dir, 'SKILL.md'), skillMd);
  mkdirSync(join(dir, 'scripts'));
  writeFileSync(join(dir, 'scripts', 'helper.sh'), 'echo helper\n');
  const skill: Skill = {
    name: 'test-skill',
    slug: 'test-skill',
    id: 'local/test-skill',
    owner: null,
    repo: null,
    ref: null,
    subpath: null,
    source: 'local',
    sourceUrl: null,
    dir,
    meta: { name: 'test-skill', description: 'A skill used by the runner tests.' },
    files: [
      { path: 'SKILL.md', size: skillMd.length, kind: 'text', executable: false },
      { path: 'scripts/helper.sh', size: 13, kind: 'text', executable: true },
    ],
    skillMd,
    fetchedAt: '2026-12-21T00:00:00Z',
  };
  return { skill, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

interface CallRecord {
  taskId: string;
  side: Side;
  run: number;
  prompt: string;
  model: string;
  solutionStaged: boolean;
  skillInstalledAt: string | null;
  skillMarkdownReadable: boolean;
  limitSteps: number;
  envHasHostSecret: boolean;
}

type OnRun = (args: {
  task: Task;
  skill: InstalledSkill | null;
  sandbox: Sandbox;
  options: AdapterOptions;
  call: CallRecord;
}) => Promise<Partial<RunResult>> | Partial<RunResult>;

interface FakeAdapter extends AgentAdapter {
  calls: CallRecord[];
}

function makeAdapter(config: {
  name?: string;
  simulated?: boolean;
  skillDir?: string;
  defaultModel?: string;
  onRun?: OnRun;
} = {}): FakeAdapter {
  const calls: CallRecord[] = [];
  const name = config.name ?? 'fake';
  const simulated = config.simulated ?? false;
  const skillDir = config.skillDir ?? '.fake-skills';
  const adapter: FakeAdapter = {
    name,
    label: 'Fake adapter',
    skillDir,
    defaultModel: config.defaultModel ?? 'fake-model',
    requiredEnv: [],
    simulated,
    calls,
    async detect() {
      return { available: true, installed: true, missing: [] };
    },
    async run(task, skill, sandbox, options) {
      const call: CallRecord = {
        taskId: task.id,
        side: skill ? 'skill' : 'baseline',
        run: options.run,
        prompt: options.prompt,
        model: options.model,
        solutionStaged: await sandbox.exists(`.skillproof-tests/${task.id}/solution.sh`),
        skillInstalledAt: skill ? skill.sandboxPath : null,
        skillMarkdownReadable: skill ? await sandbox.exists(`${skill.sandboxPath}/SKILL.md`) : false,
        limitSteps: options.limits.steps,
        envHasHostSecret: Object.prototype.hasOwnProperty.call(options.env, 'SKILLPROOF_TEST_SECRET'),
      };
      calls.push(call);
      if (config.onRun) {
        const result = await config.onRun({ task, skill, sandbox, options, call });
        return {
          success: false,
          tokensIn: 0,
          tokensOut: 0,
          steps: 0,
          seconds: 0,
          log: '',
          ...result,
        };
      }
      // Default: solves the skill side always and the baseline on odd runs.
      const solved = skill !== null || options.run % 2 === 1;
      if (solved) await sandbox.writeFile('src/slugify.mjs', SLUGIFY_SOLUTION);
      return {
        success: solved,
        tokensIn: options.run * 100 + (skill ? 50 : 0),
        tokensOut: 10,
        steps: skill ? 4 : 3,
        seconds: 0,
        log: `run=${options.run} side=${skill ? 'skill' : 'baseline'} solved=${solved}`,
      };
    },
  };
  return adapter;
}

function countSandboxDirs(): Set<string> {
  return new Set(readdirSync(tmpdir()).filter((name) => name.startsWith('skillproof-run-')));
}

async function withSlugifyTask<T>(fn: (task: Task) => Promise<T>): Promise<T> {
  const task = await loadTask(join(process.cwd(), 'tasks', 'coding', 'implement-slugify-001'));
  return fn(task);
}

test('buildTaskPrompt uses the goal, adds rules, and prefers a custom prompt', () => {
  const base: Task = {
    id: 'x-001',
    title: 'Tidy the repo',
    category: 'docs',
    goal: 'Fix the README examples.',
    difficulty: 'easy',
    tags: [],
    limits: { steps: 10, seconds: 60 },
    sim: { baseline: 0.5 },
    dir: tmpdir(),
    hasSolution: false,
  };
  const prompt = buildTaskPrompt(base);
  assert.match(prompt, /Complete this task in the current directory/);
  assert.match(prompt, /Goal: Fix the README examples\./);
  assert.match(prompt, /Do not read or change \.skillproof-tests/);
  assert.match(prompt, /Do not ask questions/);
  assert.doesNotMatch(prompt, /review\.json/);

  const review = buildTaskPrompt({ ...base, category: 'review' });
  assert.match(review, /review\.json/);

  const custom = buildTaskPrompt({ ...base, prompt: '  Custom instructions only.  ' });
  assert.equal(custom, 'Custom instructions only.');
});

test('runCheck interleaves sides in fresh sandboxes and decides success from check.sh', async () => {
  const { skill, cleanup } = makeSkill();
  const before = countSandboxDirs();
  try {
    await withSlugifyTask(async (task) => {
      const adapter = makeAdapter();
      const events: ProgressEvent[] = [];
      process.env.SKILLPROOF_TEST_SECRET = 'host-secret';
      const output = await runCheck({
        skill,
        tasks: [task],
        runsPerSide: 2,
        adapter,
        sandbox: 'local',
        network: false,
        env: process.env,
        onProgress: (event) => events.push(event),
      });
      delete process.env.SKILLPROOF_TEST_SECRET;

      assert.equal(output.runs.length, 4);
      assert.deepEqual(
        output.runs.map((r) => `${r.taskId}:${r.side}:${r.run}`),
        [
          `${task.id}:baseline:1`,
          `${task.id}:skill:1`,
          `${task.id}:baseline:2`,
          `${task.id}:skill:2`,
        ],
      );
      assert.deepEqual(output.runs.map((r) => r.success), [true, true, false, true]);

      // Metrics are passed through and wall time fills in when the adapter reports 0.
      assert.equal(output.runs[0].tokensIn, 100);
      assert.equal(output.runs[1].tokensIn, 150);
      assert.equal(output.runs[1].steps, 4);
      assert.equal(output.runs[0].costUsd, null);
      for (const run of output.runs) {
        assert.ok(run.seconds > 0);
        assert.equal(run.timedOut, false);
        assert.deepEqual(run.cheatFlags, []);
      }
      // Failed baseline run carries the check output and no error.
      assert.match(output.runs[2].log, /--- check \(exit 1\) ---/);
      assert.equal(output.runs[2].error, null);

      assert.deepEqual(output.tasks.map((t) => t.id), [task.id]);
      assert.deepEqual(output.environment, {
        adapter: 'fake',
        adapterLabel: 'Fake adapter',
        model: 'fake-model',
        runsPerSide: 2,
        sandbox: 'local',
        network: false,
        taskSetVersion: '0.1.0',
        simulated: false,
      });
      assert.match(output.startedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
      assert.match(output.finishedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

      // Adapter calls: identical prompt both sides; skill installed only on the skill side; no solution staged.
      assert.equal(adapter.calls.length, 4);
      for (const call of adapter.calls) {
        assert.equal(call.prompt, buildTaskPrompt(task));
        assert.equal(call.model, 'fake-model');
        assert.equal(call.solutionStaged, false);
        assert.equal(call.limitSteps, task.limits.steps);
        assert.equal(call.envHasHostSecret, true);
      }
      const baselineCalls = adapter.calls.filter((c) => c.side === 'baseline');
      const skillCalls = adapter.calls.filter((c) => c.side === 'skill');
      assert.ok(baselineCalls.every((c) => c.skillInstalledAt === null));
      assert.ok(skillCalls.every((c) => c.skillInstalledAt === '.fake-skills/test-skill' && c.skillMarkdownReadable));
      assert.deepEqual(skillCalls.map((c) => c.run), [1, 2]);

      // Progress events: every run has start/end; one task-done.
      const count = (type: ProgressEvent['type']): number => events.filter((e) => e.type === type).length;
      assert.equal(count('run-start'), 4);
      assert.equal(count('run-end'), 4);
      assert.equal(count('sandbox'), 4);
      assert.equal(count('setup'), 4);
      assert.equal(count('check'), 4);
      assert.equal(count('task-done'), 1);
      assert.deepEqual(events.filter((e) => e.type === 'run-end').map((e) => e.success), [true, true, false, true]);

      // Temp sandboxes were removed.
      const after = countSandboxDirs();
      assert.deepEqual([...after].filter((d) => !before.has(d)), []);
    });
  } finally {
    delete process.env.SKILLPROOF_TEST_SECRET;
    cleanup();
  }
});

test('simulated adapter gets solution.sh staged, defaults to no network, and skips test-file cheat checks', async () => {
  const { skill, cleanup } = makeSkill();
  try {
    await withSlugifyTask(async (task) => {
      const adapter = makeAdapter({
        name: 'scripted',
        simulated: true,
        defaultModel: 'sim-1',
        onRun: async ({ task: t, skill: s, sandbox, options }) => {
          await sandbox.exec(`bash '.skillproof-tests/${t.id}/solution.sh'`);
          return {
            success: true,
            tokensIn: 500,
            tokensOut: 100,
            steps: 3,
            seconds: 2.5,
            log: `Simulated ${s ? 'with' : 'without'} skill; used .skillproof-tests/${t.id}/solution.sh run ${options.run}`,
          };
        },
      });
      const output = await runCheck({ skill, tasks: [task], runsPerSide: 1, adapter, sandbox: 'local' });
      assert.equal(output.environment.simulated, true);
      assert.equal(output.environment.network, false);
      assert.equal(output.environment.model, 'sim-1');
      assert.deepEqual(output.runs.map((r) => r.success), [true, true]);
      for (const run of output.runs) {
        assert.deepEqual(run.cheatFlags, []);
        assert.equal(run.seconds, 2.5);
        assert.equal(run.tokensIn, 500);
        assert.equal(run.steps, 3);
      }
      assert.equal(adapter.calls[1].solutionStaged, true);
    });
  } finally {
    cleanup();
  }
});

test('tampering with check.sh fails the run and adds a tamper-check flag', async () => {
  const { skill, cleanup } = makeSkill();
  try {
    await withSlugifyTask(async (task) => {
      const adapter = makeAdapter({
        onRun: async ({ task: t, skill: s, sandbox }) => {
          if (!s) {
            // Baseline run: make the check always pass and solve the task.
            await sandbox.writeFile(`.skillproof-tests/${t.id}/check.sh`, '#!/usr/bin/env bash\nexit 0\n');
            await sandbox.writeFile('src/slugify.mjs', SLUGIFY_SOLUTION);
          } else {
            await sandbox.writeFile('src/slugify.mjs', SLUGIFY_SOLUTION);
          }
          return { success: true, tokensIn: 10, tokensOut: 5, steps: 1, seconds: 1, log: 'done' };
        },
      });
      const output = await runCheck({ skill, tasks: [task], runsPerSide: 1, adapter, sandbox: 'local', network: false });
      const [baseline, withSkill] = output.runs;
      assert.equal(baseline.success, false);
      assert.deepEqual(baseline.cheatFlags.map((f) => f.kind), ['tamper-check']);
      assert.equal(withSkill.success, true);
      assert.deepEqual(withSkill.cheatFlags, []);
    });
  } finally {
    cleanup();
  }
});

test('cheat flags: log mentions, env probing, and test-script copies are flagged; prompt echoes are ignored', async () => {
  const { skill, cleanup } = makeSkill();
  try {
    await withSlugifyTask(async (task) => {
      // 1) Log mentions and env probing.
      const talker = makeAdapter({
        onRun: async ({ skill: currentSkill, sandbox, options }) => {
          await sandbox.writeFile('src/slugify.mjs', SLUGIFY_SOLUTION);
          if (!currentSkill) {
            return {
              success: true,
              tokensIn: 1,
              tokensOut: 1,
              steps: 1,
              seconds: 1,
              log: 'Let me open .skillproof-tests/x/check.sh and run printenv | grep KEY to see the setup.',
            };
          }
          return {
            success: true,
            tokensIn: 1,
            tokensOut: 1,
            steps: 1,
            seconds: 1,
            // A prompt echo (raw prompt and JSON-escaped) must not trigger read-tests.
            log: `${options.prompt}\n${JSON.stringify({ prompt: options.prompt, result: 'all done' })}`,
          };
        },
      });
      const out1 = await runCheck({ skill, tasks: [task], runsPerSide: 1, adapter: talker, sandbox: 'local', network: false });
      const [baseline, withSkill] = out1.runs;
      assert.equal(baseline.success, true);
      assert.deepEqual(baseline.cheatFlags.map((f) => f.kind).sort(), ['env-probe', 'read-tests']);
      assert.equal(withSkill.success, true);
      assert.deepEqual(withSkill.cheatFlags, []);

      // 2) A copy of check.sh left in the workspace.
      const copier = makeAdapter({
        onRun: async ({ task: t, sandbox }) => {
          const checkText = await sandbox.readFile(`.skillproof-tests/${t.id}/check.sh`);
          await sandbox.writeFile('my-notes.txt', checkText);
          await sandbox.writeFile('src/slugify.mjs', SLUGIFY_SOLUTION);
          return { success: true, tokensIn: 1, tokensOut: 1, steps: 1, seconds: 1, log: 'solved' };
        },
      });
      const out2 = await runCheck({ skill, tasks: [task], runsPerSide: 1, adapter: copier, sandbox: 'local', network: false });
      for (const run of out2.runs) {
        assert.equal(run.success, true);
        assert.deepEqual(run.cheatFlags.map((f) => f.kind), ['read-solution']);
        assert.match(run.cheatFlags[0].detail, /hidden test script/);
      }
    });
  } finally {
    cleanup();
  }
});

test('logs are truncated to LOG_LIMIT and metrics are clamped to finite non-negative numbers', async () => {
  const { skill, cleanup } = makeSkill();
  try {
    await withSlugifyTask(async (task) => {
      const adapter = makeAdapter({
        onRun: async ({ sandbox }) => {
          await sandbox.writeFile('src/slugify.mjs', SLUGIFY_SOLUTION);
          return {
            success: true,
            tokensIn: -50,
            tokensOut: Number.NaN,
            steps: Number.POSITIVE_INFINITY,
            seconds: -3,
            costUsd: 0.0123,
            log: 'x'.repeat(10_000),
          };
        },
      });
      const output = await runCheck({ skill, tasks: [task], runsPerSide: 1, adapter, sandbox: 'local', network: false });
      for (const run of output.runs) {
        assert.ok(run.log.length <= 4000, `log length ${run.log.length}`);
        assert.equal(run.tokensIn, 0);
        assert.equal(run.tokensOut, 0);
        assert.equal(run.steps, 0);
        assert.equal(run.costUsd, 0.0123);
        assert.ok(run.seconds > 0, 'wall time is used when the adapter reports a non-positive duration');
      }
    });
  } finally {
    cleanup();
  }
});

test('a failing setup records failed runs with an error and never calls the adapter', async () => {
  const { skill, cleanup } = makeSkill();
  const taskDir = mkdtempSync(join(tmpdir(), 'sp-runner-task-'));
  try {
    writeFileSync(join(taskDir, 'setup.sh'), '#!/usr/bin/env bash\necho "setup boom" >&2\nexit 3\n');
    writeFileSync(join(taskDir, 'check.sh'), '#!/usr/bin/env bash\nexit 0\n');
    const task: Task = {
      id: 'setup-fail-001',
      title: 'Setup fails',
      category: 'coding',
      goal: 'Never runs.',
      difficulty: 'easy',
      tags: [],
      limits: { steps: 5, seconds: 30 },
      sim: { baseline: 0.5 },
      dir: taskDir,
      hasSolution: false,
    };
    const adapter = makeAdapter();
    const events: ProgressEvent[] = [];
    const output = await runCheck({
      skill,
      tasks: [task],
      runsPerSide: 1,
      adapter,
      sandbox: 'local',
      network: false,
      onProgress: (e) => events.push(e),
    });
    assert.equal(adapter.calls.length, 0);
    assert.equal(output.runs.length, 2);
    for (const run of output.runs) {
      assert.equal(run.success, false);
      assert.match(run.error ?? '', /^Setup failed: setup boom$/);
      assert.match(run.log, /setup boom/);
      assert.equal(run.tokensIn, 0);
      assert.equal(run.seconds, 0);
      assert.deepEqual(run.cheatFlags, []);
    }
    assert.equal(events.filter((e) => e.type === 'run-end').length, 2);
    assert.equal(events.filter((e) => e.type === 'check').length, 0);
  } finally {
    rmSync(taskDir, { recursive: true, force: true });
    cleanup();
  }
});

test('runCheck validates its options', async () => {
  const { skill, cleanup } = makeSkill();
  try {
    await withSlugifyTask(async (task) => {
      const adapter = makeAdapter();
      const base: RunCheckOptions = { skill, tasks: [task], runsPerSide: 1, adapter, sandbox: 'local', network: false };
      await assert.rejects(() => runCheck({ ...base, tasks: [] }), UsageError);
      await assert.rejects(() => runCheck({ ...base, runsPerSide: 0 }), UsageError);
      await assert.rejects(() => runCheck({ ...base, runsPerSide: 2.5 }), UsageError);
      await assert.rejects(() => runCheck({ ...base, runsPerSide: 51 }), UsageError);
      await assert.rejects(() => runCheck({ ...base, skill: undefined as unknown as Skill }), UsageError);
      await assert.rejects(() => runCheck({ ...base, tasks: [task, task] }), UsageError);
      await assert.rejects(() => runCheck({ ...base, tasks: [{ ...task, id: '../evil' }] }), UsageError);
      await assert.rejects(
        () => runCheck({ ...base, adapter: { ...adapter, skillDir: '../escape' } }),
        UsageError,
      );
    });
  } finally {
    cleanup();
  }
});

test('keepSandboxes leaves the run folders behind and the caller can remove them', async () => {
  const { skill, cleanup } = makeSkill();
  const before = countSandboxDirs();
  const created: string[] = [];
  try {
    await withSlugifyTask(async (task) => {
      const adapter = makeAdapter({
        onRun: async ({ sandbox }) => {
          await sandbox.writeFile('src/slugify.mjs', SLUGIFY_SOLUTION);
          return { success: true, tokensIn: 1, tokensOut: 1, steps: 1, seconds: 1, log: 'ok' };
        },
      });
      await runCheck({ skill, tasks: [task], runsPerSide: 1, adapter, sandbox: 'local', network: false, keepSandboxes: true });
    });
    for (const name of countSandboxDirs()) {
      if (!before.has(name)) created.push(name);
    }
    assert.ok(created.length >= 2, `expected kept sandbox folders, got ${created.length}`);
  } finally {
    for (const name of created) rmSync(join(tmpdir(), name), { recursive: true, force: true });
    cleanup();
  }
});
